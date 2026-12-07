import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import fetch from 'node-fetch';
import { once } from 'node:events';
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
        $lookup: {
            from: sessionCollection,
            let: { studentId: '$_id' },
            pipeline: [
                { $match: { $expr: { $eq: ['$user', '$$studentId'] }, status: 'completed' } },
                { $sort: { endTime: -1, createdAt: -1 } }, { $skip: 1 }, { $limit: 1 },
                { $project: { _id: 0, score: '$overallScore' } },
            ],
            as: 'previousStats',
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
            previousScore: { $arrayElemAt: ['$previousStats.score', 0] },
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
            latestScore: 1, bestScore: 1, previousScore: 1, latestSessionId: 1,
            latestInterviewDate: 1, lastInterviewDate: 1, activeInLast30Days: 1,
            readiness: 1,
        },
    },
];

const safeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const validId = (id) => mongoose.Types.ObjectId.isValid(id);
const readinessValues = ['Placement Ready', 'Almost Ready', 'Needs Improvement', 'Not Evaluated'];
const parseStudentFilters = (query) => {
    const match = {};
    if (query.department) {
        if (!departments.includes(String(query.department))) throw Object.assign(new Error('Invalid department.'), { statusCode: 400 });
        match.department = String(query.department);
    }
    if (query.year !== undefined && query.year !== '') {
        if (!/^[1-4]$/.test(String(query.year))) throw Object.assign(new Error('Year must be between 1 and 4.'), { statusCode: 400 });
        match.year = Number(query.year);
    }
    if (query.readiness) {
        if (!readinessValues.includes(String(query.readiness))) throw Object.assign(new Error('Invalid readiness filter.'), { statusCode: 400 });
        match.readiness = String(query.readiness);
    }
    if (query.search) {
        const pattern = new RegExp(safeRegex(String(query.search).trim().slice(0, 100)), 'i');
        match.$or = [{ name: pattern }, { email: pattern }, { rollNumber: pattern }];
    }
    return match;
};
const reportStringList = (value) => {
    const ignored = new Set(['none', 'insufficient data']);
    const values = Array.isArray(value) ? value : value == null ? [] : [value];
    if (values.length > 1 && values.every((item) => typeof item === 'string' && item.length === 1)) return [];
    return values.flatMap((item) => typeof item === 'string'
        ? item.split(/[\n;•]+/).map((part) => part.replace(/^\s*[-*]\s*/, '').trim()).filter((part) => part && !ignored.has(part.toLowerCase()))
        : []);
};

const getOverview = asyncHandler(async (req, res) => {
    const now = Date.now();
    const currentWeekStart = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const previousWeekStart = new Date(now - 14 * 24 * 60 * 60 * 1000);
    const [studentRows, interviewRows, activeRows, weeklyRows] = await Promise.all([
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
        Session.aggregate([
            { $match: { status: 'completed', $expr: { $gte: [{ $ifNull: ['$endTime', '$createdAt'] }, previousWeekStart] } } },
            { $group: {
                _id: null,
                current: { $sum: { $cond: [{ $gte: [{ $ifNull: ['$endTime', '$createdAt'] }, currentWeekStart] }, 1, 0] } },
                previous: { $sum: { $cond: [{ $lt: [{ $ifNull: ['$endTime', '$createdAt'] }, currentWeekStart] }, 1, 0] } },
            } },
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
        completedSessionsLast7Days: weeklyRows[0]?.current || 0,
        completedSessionsPrevious7Days: weeklyRows[0]?.previous || 0,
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
    const pageValue = req.query.page === undefined ? 1 : Number(req.query.page);
    const limitValue = req.query.limit === undefined ? 20 : Number(req.query.limit);
    if (!Number.isInteger(pageValue) || pageValue < 1) { res.status(400); throw new Error('Page must be a positive integer.'); }
    if (!Number.isInteger(limitValue) || limitValue < 1) { res.status(400); throw new Error('Limit must be a positive integer.'); }
    const page = pageValue;
    const limit = Math.min(limitValue, 50);
    const match = parseStudentFilters(req.query);
    const allowedSort = {
        name: { name: 1 },
        score: { latestScore: -1, name: 1 },
        readiness: { readiness: 1, name: 1 },
        registered: { registeredAt: -1 },
        recent: { lastInterviewDate: -1, registeredAt: -1 },
    };
    if (req.query.sort && !Object.hasOwn(allowedSort, req.query.sort)) { res.status(400); throw new Error('Invalid sort option.'); }
    const sort = allowedSort[req.query.sort] || allowedSort.registered;
    const rows = await User.aggregate([
        ...studentReadinessPipeline(),
        { $match: match },
        { $facet: {
            students: [
                { $sort: sort }, { $skip: (page - 1) * limit }, { $limit: limit },
                { $project: { _id: 1, name: 1, email: 1, department: 1, year: 1, rollNumber: 1, latestScore: 1, bestScore: 1, previousScore: 1, readiness: 1, attempts: 1, lastInterviewDate: 1, registeredAt: 1, profileCompleted: 1 } },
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
        reportTextIncomplete: [latest?.report?.strengths, latest?.report?.weaknesses, latest?.report?.focusAreas, latest?.report?.studySuggestions].some((items) => Array.isArray(items) && items.length > 1 && items.every((item) => typeof item === 'string' && item.length === 1)),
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

const getAttention = asyncHandler(async (_req, res) => {
    const rows = await User.aggregate(studentReadinessPipeline());
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const students = rows.flatMap((student) => {
        const reasons = [];
        if (!student.profileCompleted) reasons.push('Profile incomplete');
        const lastActivity = student.lastInterviewDate ? new Date(student.lastInterviewDate).getTime() : new Date(student.registeredAt).getTime();
        if (Number.isFinite(lastActivity) && lastActivity <= cutoff) reasons.push('No interview in 7+ days');
        if (student.latestScore != null && student.previousScore != null && student.latestScore < student.previousScore) reasons.push('Score dropped');
        return reasons.length ? [{
            _id: student._id, name: student.name || '', department: student.department || '', year: student.year || null,
            readiness: student.readiness || 'Not Evaluated', latestScore: student.latestScore ?? null,
            previousScore: student.previousScore ?? null, lastInterviewDate: student.lastInterviewDate || null, reasons,
        }] : [];
    }).sort((a, b) => (a.lastInterviewDate ? new Date(a.lastInterviewDate).getTime() : 0) - (b.lastInterviewDate ? new Date(b.lastInterviewDate).getTime() : 0));
    res.json({ students });
});

const getLeaderboard = asyncHandler(async (_req, res) => {
    const rows = await User.aggregate([
        ...studentReadinessPipeline(),
        { $match: { latestScore: { $ne: null } } },
        { $facet: {
            top: [{ $sort: { latestScore: -1, name: 1 } }, { $limit: 3 }],
            support: [{ $sort: { latestScore: 1, name: 1 } }, { $limit: 3 }],
        } },
        { $project: { top: 1, support: 1 } },
    ]);
    const safe = (row) => ({ _id: row._id, name: row.name || '', department: row.department || '', latestScore: Number(row.latestScore) || 0, readiness: row.readiness || 'Not Evaluated' });
    res.json({ top: (rows[0]?.top || []).map(safe), support: (rows[0]?.support || []).map(safe) });
});

const getCollegeTrend = asyncHandler(async (_req, res) => {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    start.setUTCDate(start.getUTCDate() - 11 * 7);
    const rows = await Session.aggregate([
        { $match: { status: 'completed', $expr: { $gte: [{ $ifNull: ['$endTime', '$createdAt'] }, start] } } },
        { $group: {
            _id: { $dateTrunc: { date: { $ifNull: ['$endTime', '$createdAt'] }, unit: 'week', startOfWeek: 'monday' } },
            averageScore: { $avg: '$overallScore' }, attempts: { $sum: 1 },
        } },
        { $sort: { _id: 1 } },
    ]);
    const byWeek = new Map(rows.map((row) => [new Date(row._id).toISOString().slice(0, 10), row]));
    const weeks = Array.from({ length: 12 }, (_, index) => {
        const date = new Date(start);
        date.setUTCDate(start.getUTCDate() + index * 7);
        const key = date.toISOString().slice(0, 10);
        const row = byWeek.get(key);
        return { weekStart: key, averageScore: row ? Math.round(row.averageScore) : null, attempts: row?.attempts || 0 };
    });
    res.json({ weeks, hasData: rows.length > 0 });
});

const getWeakestTopics = asyncHandler(async (_req, res) => {
    const rows = await Session.aggregate([
        { $match: { status: 'completed', 'report.topicAnalysis.0': { $exists: true } } },
        { $sort: { user: 1, endTime: -1, createdAt: -1 } },
        { $group: { _id: '$user', topicAnalysis: { $first: '$report.topicAnalysis' } } },
        { $unwind: '$topicAnalysis' },
        { $match: { 'topicAnalysis.topic': { $type: 'string' }, 'topicAnalysis.level': { $type: 'string' } } },
        { $addFields: {
            topicKey: { $toLower: { $trim: { input: '$topicAnalysis.topic' } } },
            levelKey: { $toLower: { $trim: { input: '$topicAnalysis.level' } } },
        } },
        { $match: { topicKey: { $ne: '' } } },
        { $group: { _id: '$topicKey', topic: { $first: { $trim: { input: '$topicAnalysis.topic' } } }, count: { $sum: 1 }, weakCount: { $sum: { $cond: [{ $eq: ['$levelKey', 'weak'] }, 1, 0] } } } },
        { $match: { weakCount: { $gt: 0 } } },
        { $sort: { weakCount: -1, count: -1, topic: 1 } },
    ]);
    const totalWeak = rows.reduce((sum, row) => sum + (row.weakCount || 0), 0);
    res.json({ topics: rows.map((row) => ({ topic: row.topic || '', count: row.weakCount || 0, share: totalWeak ? Math.round((row.weakCount / totalWeak) * 100) : 0 })), totalWeak });
});

const getBreakdown = asyncHandler(async (req, res) => {
    const by = String(req.query.by || 'role');
    if (!['role', 'round'].includes(by)) { res.status(400); throw new Error('by must be role or round.'); }
    const field = by === 'role' ? { $ifNull: ['$jobRole', { $ifNull: ['$role', 'Not specified'] }] } : { $ifNull: ['$interviewRound', 'Not specified'] };
    const items = await Session.aggregate([
        { $match: { status: 'completed' } },
        { $group: { _id: field, averageScore: { $avg: '$overallScore' }, attempts: { $sum: 1 } } },
        { $sort: { averageScore: -1, _id: 1 } },
        { $project: { _id: 0, label: { $ifNull: ['$_id', 'Not specified'] }, averageScore: { $round: ['$averageScore', 0] }, attempts: 1 } },
    ]);
    res.json({ by, items: items.map((row) => ({ label: row.label || 'Not specified', averageScore: Number(row.averageScore) || 0, attempts: Number(row.attempts) || 0 })) });
});

const relativeTime = (date) => {
    const hours = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 3600000));
    if (hours < 1) return 'Just now';
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
};

const getActivity = asyncHandler(async (req, res) => {
    const rawLimit = req.query.limit === undefined ? 10 : Number(req.query.limit);
    if (!Number.isInteger(rawLimit) || rawLimit < 1) { res.status(400); throw new Error('Limit must be a positive integer.'); }
    const limit = Math.min(rawLimit, 50);
    const rows = await Session.aggregate([
        { $match: { status: 'completed' } },
        { $sort: { endTime: -1, createdAt: -1 } }, { $limit: limit },
        { $lookup: { from: userCollection, localField: 'user', foreignField: '_id', as: 'student' } },
        { $unwind: { path: '$student', preserveNullAndEmptyArrays: true } },
        { $project: { _id: 1, studentId: '$student._id', studentName: { $ifNull: ['$student.name', 'Student'] }, jobRole: { $ifNull: ['$jobRole', { $ifNull: ['$role', 'interview'] }] }, overallScore: 1, date: { $ifNull: ['$endTime', '$createdAt'] } } },
    ]);
    res.json({ activity: rows.map((row) => ({ ...row, jobRole: row.jobRole || 'interview', overallScore: Number(row.overallScore) || 0, relativeTime: relativeTime(row.date) })) });
});

const csvCell = (value) => {
    let text = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
    if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
};

const exportStudents = asyncHandler(async (req, res) => {
    const match = parseStudentFilters(req.query);
    const today = new Date().toISOString().slice(0, 10);
    res.status(200);
    res.set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="tpo-students-${today}.csv"`,
        'Cache-Control': 'no-store',
    });
    res.write('\uFEFF');
    res.write('Name,Email,Roll number,Department,Year,Latest score,Best score,Attempts,Readiness,Last interview date\r\n');
    const cursor = User.aggregate([
        ...studentReadinessPipeline(), { $match: match }, { $sort: { registeredAt: -1 } },
        { $project: { name: 1, email: 1, rollNumber: 1, department: 1, year: 1, latestScore: 1, bestScore: 1, attempts: 1, readiness: 1, lastInterviewDate: 1 } },
    ]).cursor({ batchSize: 500 });
    try {
        for await (const student of cursor) {
            const values = [student.name, student.email, student.rollNumber, student.department, student.year, student.latestScore, student.bestScore, student.attempts, student.readiness, student.lastInterviewDate];
            if (!res.write(`${values.map(csvCell).join(',')}\r\n`)) await once(res, 'drain');
        }
        res.end();
    } catch (error) {
        cursor.close();
        if (!res.headersSent) throw error;
        res.destroy(error);
    }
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
    getAttention, getLeaderboard, getCollegeTrend, getWeakestTopics, getBreakdown, getActivity, exportStudents,
    getSessions, getSessionById,
};
