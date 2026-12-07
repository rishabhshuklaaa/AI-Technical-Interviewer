import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import fetch from 'node-fetch';
import User from '../models/User.js';
import Session from '../models/SessionModel.js';
import TpoInsight from '../models/TpoInsight.js';
import { departments } from '../Config/interviewOptions.js';
import { readinessLabel, readinessThresholds } from '../Config/readiness.js';
import { getSessionById, getSessions } from './adminController.js';

const sessionCollection = Session.collection.name;
const userCollection = User.collection.name;
const recentCutoff = () => new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
const cacheCutoff = () => new Date(Date.now() - 24 * 60 * 60 * 1000);

const studentReadinessPipeline = (since = recentCutoff()) => [
    { $match: { role: 'student' } },
    {
        $lookup: {
            from: sessionCollection,
            let: { studentId: '$_id' },
            pipeline: [
                { $match: { $expr: { $eq: ['$user', '$$studentId'] } } },
                { $group: {
                    _id: null,
                    attempts: { $sum: 1 },
                    lastInterviewDate: { $max: '$createdAt' },
                    activeCount: { $max: { $cond: [{ $gte: ['$createdAt', since] }, 1, 0] } },
                } },
            ],
            as: 'activityStats',
        },
    },
    {
        $lookup: {
            from: sessionCollection,
            let: { studentId: '$_id' },
            pipeline: [
                { $match: { $expr: { $eq: ['$user', '$$studentId'] }, status: 'completed' } },
                { $sort: { endTime: -1, createdAt: -1 } },
                { $group: {
                    _id: null,
                    latestScore: { $first: '$overallScore' },
                    latestSessionId: { $first: '$_id' },
                    latestInterviewDate: { $first: { $ifNull: ['$endTime', '$createdAt'] } },
                    bestScore: { $max: '$overallScore' },
                    completedAttempts: { $sum: 1 },
                } },
            ],
            as: 'completedStats',
        },
    },
    {
        $addFields: {
            activity: { $ifNull: [{ $arrayElemAt: ['$activityStats', 0] }, {}] },
            latest: { $ifNull: [{ $arrayElemAt: ['$completedStats', 0] }, {}] },
        },
    },
    {
        $addFields: {
            attempts: { $ifNull: ['$activity.attempts', 0] },
            lastInterviewDate: '$activity.lastInterviewDate',
            activeInLast30Days: { $gt: [{ $ifNull: ['$activity.activeCount', 0] }, 0] },
            latestScore: '$latest.latestScore',
            latestSessionId: '$latest.latestSessionId',
            latestInterviewDate: '$latest.latestInterviewDate',
            bestScore: '$latest.bestScore',
            readiness: {
                $switch: {
                    branches: [
                        { case: { $eq: [{ $ifNull: ['$latest.latestScore', null] }, null] }, then: 'Not Evaluated' },
                        { case: { $gte: ['$latest.latestScore', readinessThresholds.placementReady] }, then: 'Placement Ready' },
                        { case: { $gte: ['$latest.latestScore', readinessThresholds.almostReady] }, then: 'Almost Ready' },
                    ],
                    default: 'Needs Improvement',
                },
            },
        },
    },
    {
        $project: {
            name: 1, email: 1, department: 1, year: 1, rollNumber: 1, cgpa: 1,
            profileCompleted: 1, registeredAt: '$createdAt', attempts: 1,
            latestScore: 1, bestScore: 1, latestSessionId: 1,
            latestInterviewDate: 1, lastInterviewDate: 1, activeInLast30Days: 1,
            readiness: 1,
        },
    },
];

const safeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const validId = (id) => mongoose.Types.ObjectId.isValid(id);
const reportStringList = (value) => {
    const ignored = new Set(['none', 'insufficient data']);
    const values = Array.isArray(value) ? value : value == null ? [] : [value];
    return values.flatMap((item) => typeof item === 'string'
        ? item.split(/[\n;•]+/).map((part) => part.replace(/^\s*[-*]\s*/, '').trim()).filter((part) => part && !ignored.has(part.toLowerCase()))
        : []);
};

const getOverview = asyncHandler(async (req, res) => {
    const [studentRows, interviewRows, activeRows] = await Promise.all([
        User.aggregate([...studentReadinessPipeline(), {
            $group: {
                _id: null,
                totalStudents: { $sum: 1 },
                profileIncomplete: { $sum: { $cond: [{ $ne: ['$profileCompleted', true] }, 1, 0] } },
                placementReady: { $sum: { $cond: [{ $eq: ['$readiness', 'Placement Ready'] }, 1, 0] } },
                averageLatestScore: { $avg: '$latestScore' },
                evaluatedStudents: { $sum: { $cond: [{ $ne: ['$latestScore', null] }, 1, 0] } },
            },
        }]),
        Session.aggregate([{ $group: {
            _id: null,
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
            pending: { $sum: { $cond: [{ $in: ['$status', ['pending', 'in-progress', 'finalizing']] }, 1, 0] } },
        } }]),
        Session.aggregate([
            { $match: { createdAt: { $gte: recentCutoff() } } },
            { $group: { _id: '$user' } },
            { $count: 'activeStudents' },
        ]),
    ]);
    const students = studentRows[0] || {};
    const interviews = interviewRows[0] || {};
    const total = interviews.total || 0;
    const readinessPercent = students.totalStudents
        ? Math.round((students.placementReady / students.totalStudents) * 100)
        : 0;
    res.json({
        totalStudents: students.totalStudents || 0,
        profileIncomplete: students.profileIncomplete || 0,
        registeredButProfileIncomplete: students.profileIncomplete || 0,
        activeStudents: activeRows[0]?.activeStudents || 0,
        interviewsTotal: total,
        interviewsCompleted: interviews.completed || 0,
        interviewsPending: interviews.pending || 0,
        completionRate: total ? Math.round(((interviews.completed || 0) / total) * 100) : 0,
        averageScore: Math.round(students.averageLatestScore || 0),
        placementReadinessPercent: readinessPercent,
        collegeReadinessScore: Math.round(students.averageLatestScore || 0),
    });
});

const getReadiness = asyncHandler(async (req, res) => {
    const rows = await User.aggregate([...studentReadinessPipeline(), {
        $group: { _id: '$readiness', count: { $sum: 1 } },
    }]);
    const counts = Object.fromEntries(rows.map((row) => [row._id, row.count]));
    res.json({
        'Placement Ready': counts['Placement Ready'] || 0,
        'Almost Ready': counts['Almost Ready'] || 0,
        'Needs Improvement': counts['Needs Improvement'] || 0,
        'Not Evaluated': counts['Not Evaluated'] || 0,
        total: Object.values(counts).reduce((sum, value) => sum + value, 0),
    });
});

const getDepartments = asyncHandler(async (req, res) => {
    const grouped = await User.aggregate([...studentReadinessPipeline(), {
        $group: {
            _id: '$department',
            studentCount: { $sum: 1 },
            evaluatedCount: { $sum: { $cond: [{ $ne: ['$latestScore', null] }, 1, 0] } },
            averageScore: { $avg: '$latestScore' },
            placementReady: { $sum: { $cond: [{ $eq: ['$readiness', 'Placement Ready'] }, 1, 0] } },
            almostReady: { $sum: { $cond: [{ $eq: ['$readiness', 'Almost Ready'] }, 1, 0] } },
            needsImprovement: { $sum: { $cond: [{ $eq: ['$readiness', 'Needs Improvement'] }, 1, 0] } },
            notEvaluated: { $sum: { $cond: [{ $eq: ['$readiness', 'Not Evaluated'] }, 1, 0] } },
        },
    }]);
    const byDepartment = new Map(grouped.map((item) => [item._id, item]));
    const result = departments.map((department) => {
        const row = byDepartment.get(department) || {};
        const evaluatedCount = row.evaluatedCount || 0;
        const averageScore = evaluatedCount ? Math.round(row.averageScore) : null;
        return {
            department,
            studentCount: row.studentCount || 0,
            evaluatedCount,
            averageScore,
            readinessPercent: evaluatedCount ? Math.round(((row.placementReady || 0) / evaluatedCount) * 100) : 0,
            readiness: {
                'Placement Ready': row.placementReady || 0,
                'Almost Ready': row.almostReady || 0,
                'Needs Improvement': row.needsImprovement || 0,
                'Not Evaluated': row.notEvaluated || 0,
            },
            needsTraining: evaluatedCount > 0 && averageScore < readinessThresholds.departmentNeedsTraining,
        };
    });
    const evaluated = result.filter((item) => item.evaluatedCount > 0);
    const best = evaluated.length ? [...evaluated].sort((a, b) => b.averageScore - a.averageScore)[0].department : null;
    const lowest = evaluated.length ? [...evaluated].sort((a, b) => a.averageScore - b.averageScore)[0].department : null;
    res.json({ departments: result, bestDepartment: best, lowestDepartment: lowest });
});

const buildSkillsQuery = (department) => {
    const pipeline = [
        { $match: { status: 'completed' } },
        { $sort: { user: 1, endTime: -1, createdAt: -1 } },
        { $group: { _id: '$user', questions: { $first: '$questions' } } },
        { $lookup: { from: userCollection, localField: '_id', foreignField: '_id', as: 'student' } },
        { $unwind: '$student' },
    ];
    if (department) pipeline.push({ $match: { 'student.department': department } });
    pipeline.push(
        { $unwind: '$questions' },
        { $match: { 'questions.status': 'evaluated', 'questions.isSubmitted': true } },
        { $group: {
            _id: null,
            technical: { $avg: '$questions.technicalScore' },
            problemSolving: { $avg: '$questions.problemSolving' },
            communication: { $avg: '$questions.communication' },
            confidence: { $avg: '$questions.confidenceScore' },
            evaluatedQuestions: { $sum: 1 },
        } },
    );
    return pipeline;
};

const skillPayload = (row) => {
    if (!row) return null;
    const skills = {
        technical: Math.round(row.technical || 0),
        problemSolving: Math.round(row.problemSolving || 0),
        communication: Math.round(row.communication || 0),
        confidence: Math.round(row.confidence || 0),
    };
    return {
        skills,
        weakestSkill: Object.entries(skills).sort((a, b) => a[1] - b[1])[0][0],
        evaluatedQuestions: row.evaluatedQuestions || 0,
    };
};

const getSkills = asyncHandler(async (req, res) => {
    const rows = await Session.aggregate(buildSkillsQuery(req.query.department));
    res.json({ department: req.query.department || null, ...(skillPayload(rows[0]) || { skills: null, weakestSkill: null, evaluatedQuestions: 0 }) });
});

const getSkillsInsights = asyncHandler(async (req, res) => {
    const department = req.query.department || 'all';
    const rows = await Session.aggregate(buildSkillsQuery(department === 'all' ? null : department));
    const skills = skillPayload(rows[0]);
    if (!skills) return res.json({ empty: true, message: 'No evaluated interviews yet. Insights will appear after students complete interviews.', paragraph: '', recommendedActions: [], generatedAt: null });

    const cached = await TpoInsight.findOne({ department });
    const fresh = cached && cached.generatedAt >= cacheCutoff();
    if (req.query.refresh !== 'true' && fresh) {
        return res.json({ empty: false, paragraph: cached.paragraph, recommendedActions: cached.recommendedActions, generatedAt: cached.generatedAt, cached: true });
    }

    try {
        const baseUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
        const response = await fetch(`${baseUrl}/generate-college-insights`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-internal-key': process.env.INTERNAL_API_KEY || '' },
            body: JSON.stringify({ aggregate: { department, ...skills } }),
        });
        if (!response.ok) throw new Error(`AI service returned ${response.status}`);
        const generated = await response.json();
        const saved = await TpoInsight.findOneAndUpdate(
            { department },
            { $set: { paragraph: generated.paragraph, recommendedActions: generated.recommendedActions, generatedAt: new Date(), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        return res.json({ empty: false, paragraph: saved.paragraph, recommendedActions: saved.recommendedActions, generatedAt: saved.generatedAt, cached: false });
    } catch (error) {
        if (cached) return res.json({ empty: false, paragraph: cached.paragraph, recommendedActions: cached.recommendedActions, generatedAt: cached.generatedAt, cached: true, stale: true });
        res.status(502);
        throw new Error('College insights are temporarily unavailable. Please retry.');
    }
});

const getStudents = asyncHandler(async (req, res) => {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 50);
    const match = {};
    if (req.query.department) match.department = req.query.department;
    if (req.query.year && /^[1-4]$/.test(String(req.query.year))) match.year = Number(req.query.year);
    if (req.query.readiness) match.readiness = req.query.readiness;
    if (req.query.search) {
        const pattern = new RegExp(safeRegex(String(req.query.search).trim().slice(0, 100)), 'i');
        match.$or = [{ name: pattern }, { email: pattern }, { rollNumber: pattern }];
    }
    const allowedSort = {
        name: { name: 1 },
        score: { latestScore: -1, name: 1 },
        readiness: { readiness: 1, name: 1 },
        registered: { registeredAt: -1 },
        recent: { lastInterviewDate: -1, registeredAt: -1 },
    };
    const sort = allowedSort[req.query.sort] || allowedSort.registered;
    const rows = await User.aggregate([
        ...studentReadinessPipeline(),
        { $match: match },
        { $facet: {
            students: [
                { $sort: sort }, { $skip: (page - 1) * limit }, { $limit: limit },
                { $project: { _id: 1, name: 1, email: 1, department: 1, year: 1, rollNumber: 1, latestScore: 1, bestScore: 1, readiness: 1, attempts: 1, lastInterviewDate: 1, registeredAt: 1, profileCompleted: 1 } },
            ],
            total: [{ $count: 'count' }],
        } },
    ]);
    const result = rows[0] || { students: [], total: [] };
    const total = result.total[0]?.count || 0;
    const now = Date.now();
    const students = result.students.map((student) => ({
        ...student,
        isNew: now - new Date(student.registeredAt).getTime() < 24 * 60 * 60 * 1000,
    }));
    res.json({ students, page, limit, total, totalPages: Math.ceil(total / limit) || 1 });
});

const getStudentDetail = asyncHandler(async (req, res) => {
    if (!validId(req.params.id)) {
        res.status(400);
        throw new Error('Invalid student id.');
    }
    const student = await User.findOne({ _id: req.params.id, role: 'student' })
        .select('name email department rollNumber year cgpa profileCompleted createdAt');
    if (!student) {
        res.status(404);
        throw new Error('Student not found.');
    }
    const aggregate = await Session.aggregate([
        { $match: { user: student._id } },
        { $facet: {
            history: [
                { $sort: { createdAt: -1 } },
                { $project: {
                    _id: 1, role: 1, jobRole: 1, jobCategory: 1, interviewerDesignation: 1,
                    interviewRound: 1, difficulty: 1, status: 1, overallScore: 1, reportStatus: 1,
                    createdAt: 1, startTime: 1, endTime: 1, deletedByStudent: 1, deletedByStudentAt: 1,
                } },
            ],
            completed: [
                { $match: { status: 'completed' } }, { $sort: { endTime: -1, createdAt: -1 } }, { $limit: 2 },
                { $project: { overallScore: 1, report: 1, endTime: 1, createdAt: 1, metrics: 1 } },
            ],
            best: [
                { $match: { status: 'completed' } },
                { $group: { _id: null, score: { $max: '$overallScore' } } },
            ],
            trend: [
                { $match: { status: 'completed' } }, { $sort: { endTime: 1, createdAt: 1 } },
                { $project: { _id: 0, date: { $ifNull: ['$endTime', '$createdAt'] }, score: '$overallScore' } },
            ],
            latestSkills: [
                { $match: { status: 'completed' } }, { $sort: { endTime: -1, createdAt: -1 } }, { $limit: 1 },
                { $unwind: '$questions' },
                { $match: { 'questions.status': 'evaluated', 'questions.isSubmitted': true } },
                { $group: {
                    _id: null,
                    technical: { $avg: '$questions.technicalScore' },
                    problemSolving: { $avg: '$questions.problemSolving' },
                    communication: { $avg: '$questions.communication' },
                    confidence: { $avg: '$questions.confidenceScore' },
                    evaluatedQuestions: { $sum: 1 },
                } },
            ],
            topicFrequency: [
                { $match: { status: 'completed' } }, { $unwind: '$questions' },
                { $match: { 'questions.status': 'evaluated', 'questions.isSubmitted': true } },
                { $group: {
                    _id: { $ifNull: ['$questions.topic', 'General'] },
                    count: { $sum: 1 },
                    averageScore: { $avg: { $avg: ['$questions.technicalScore', '$questions.problemSolving', '$questions.communication', '$questions.confidenceScore'] } },
                } },
                { $sort: { count: -1, averageScore: -1 } },
                { $project: { _id: 0, topic: '$_id', count: 1, averageScore: { $round: ['$averageScore', 0] } } },
            ],
        } },
    ]);
    const result = aggregate[0] || {};
    const completed = result.completed || [];
    const latest = completed[0] || null;
    const previous = completed[1] || null;
    const readiness = readinessLabel(latest?.overallScore);
    res.json({
        student: { ...student.toObject(), registeredAt: student.createdAt },
        readiness,
        latestScore: latest?.overallScore ?? null,
        bestScore: result.best?.[0]?.score ?? null,
        attempts: result.history?.length || 0,
        lastInterviewDate: result.history?.[0]?.createdAt || null,
        skillAverages: skillPayload(result.latestSkills?.[0])?.skills || null,
        strengths: reportStringList(latest?.report?.strengths),
        weaknesses: reportStringList(latest?.report?.weaknesses),
        topicFrequency: result.topicFrequency || [],
        focusAreas: reportStringList(latest?.report?.focusAreas),
        studySuggestions: reportStringList(latest?.report?.studySuggestions),
        scoreTrend: result.trend || [],
        improvementDelta: latest && previous ? Math.round(latest.overallScore - previous.overallScore) : null,
        history: result.history || [],
    });
});

const deleteStudent = asyncHandler(async (req, res) => {
    if (!validId(req.params.id)) {
        res.status(400);
        throw new Error('Invalid student id.');
    }
    const student = await User.findById(req.params.id).select('_id role');
    if (!student) {
        res.status(404);
        throw new Error('Student not found.');
    }
    if (student.role === 'tpo') {
        res.status(403);
        throw new Error('TPO accounts cannot be deleted from the student directory.');
    }
    if (student.role !== 'student') {
        res.status(403);
        throw new Error('Only student accounts can be deleted here.');
    }
    await Session.deleteMany({ user: student._id });
    await User.deleteOne({ _id: student._id, role: 'student' });
    req.app.get('io')?.in(student._id.toString()).disconnectSockets(true);
    res.json({ id: student._id, deleted: true });
});

const deleteTpoSession = asyncHandler(async (req, res) => {
    if (!validId(req.params.id)) {
        res.status(400);
        throw new Error('Invalid session id.');
    }
    const session = await Session.findByIdAndDelete(req.params.id);
    if (!session) {
        res.status(404);
        throw new Error('Session not found.');
    }
    res.json({ id: session._id, deleted: true });
});

export {
    getOverview, getReadiness, getDepartments, getSkills, getSkillsInsights,
    getStudents, getStudentDetail, deleteStudent, deleteTpoSession,
    getSessions, getSessionById,
};
