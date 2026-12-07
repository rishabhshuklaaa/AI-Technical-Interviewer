import asyncHandler from 'express-async-handler';
import Session from '../models/SessionModel.js';
import fetch from 'node-fetch';
import fs from 'fs';
import FormData from 'form-data';
import path from 'path';
import { jobCategories, jobRolesByCategory, isValidInterview } from '../Config/interviewOptions.js';
import { readinessLabel } from '../Config/readiness.js';

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';
const sessionQueues = new Map();

const pushSocketUpdate = (io, userId, sessionId, status, message, session = null) => {
    if (!io || !userId) return;
    io.to(userId.toString()).emit('sessionUpdate', { sessionId: sessionId.toString(), status, message, session });
};

const removeUpload = (filePath) => {
    if (filePath && fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch (error) { console.error(`Upload cleanup failed: ${error.message}`); }
    }
};

const queueForSession = (sessionId, task) => {
    const key = sessionId.toString();
    const prior = sessionQueues.get(key) || Promise.resolve();
    const current = prior.catch(() => {}).then(task);
    const tail = current.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, 350)));
    sessionQueues.set(key, tail);
    tail.finally(() => {
        if (sessionQueues.get(key) === tail) sessionQueues.delete(key);
    });
    return current;
};

const updateQuestion = async (sessionId, questionId, fields) => {
    const updates = Object.fromEntries(Object.entries(fields).map(([key, value]) => [`questions.$.${key}`, value]));
    return Session.findOneAndUpdate(
        { _id: sessionId, 'questions._id': questionId },
        { $set: updates },
        { new: true, runValidators: true }
    );
};

const callAiService = async (endpoint, payload) => {
    const response = await fetch(`${AI_SERVICE_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-key': process.env.INTERNAL_API_KEY || '' },
        body: JSON.stringify(payload),
    });
    if (!response.ok) {
        const details = await response.text();
        throw new Error(`AI service ${endpoint} returned ${response.status}: ${details}`);
    }
    return response.json();
};

const reportSessionPayload = (session) => ({
    _id: session._id,
    role: session.role,
    jobRole: session.jobRole,
    department: session.department,
    jobCategory: session.jobCategory,
    interviewerDesignation: session.interviewerDesignation,
    interviewRound: session.interviewRound,
    difficulty: session.difficulty,
    readinessLevel: readinessLabel(session.overallScore),
    overallScore: session.overallScore,
    startTime: session.startTime,
    endTime: session.endTime,
    questions: session.questions.map((question) => ({
        questionText: question.questionText,
        questionType: question.questionType,
        topic: question.topic,
        status: question.status,
        isSubmitted: question.isSubmitted,
        isEvaluated: question.isEvaluated,
        technicalScore: question.technicalScore,
        problemSolving: question.problemSolving,
        communication: question.communication,
        confidenceScore: question.confidenceScore,
        reason: question.reason,
        recommendation: question.recommendation,
        improvedAnswer: question.improvedAnswer,
        voiceTranscript: question.userAnswerText,
        typedAnswer: question.typedAnswer,
        code: question.userSubmittedCode,
    })),
});

const generateReportAsync = async (sessionId, io, userId) => {
    await Session.findByIdAndUpdate(sessionId, { $set: { reportStatus: 'generating' } });
    try {
        const session = await Session.findById(sessionId);
        if (!session) return;
        const report = await callAiService('/generate-report', { session: reportSessionPayload(session) });
        const latestSession = await Session.findById(sessionId).select('questions');
        const pendingAtStart = new Set(session.questions
            .filter((question) => question.isSubmitted && !question.isEvaluated)
            .map((question) => question._id.toString()));
        const evaluationCompletedDuringGeneration = latestSession?.questions.some((question) =>
            pendingAtStart.has(question._id.toString()) && question.isEvaluated
        );
        if (evaluationCompletedDuringGeneration) return generateReportAsync(sessionId, io, userId);
        const updated = await Session.findByIdAndUpdate(sessionId, {
            $set: { report, reportStatus: 'ready' },
        }, { new: true });
        pushSocketUpdate(io, userId || session.user, sessionId, 'REPORT_READY', 'Your interview report is ready.', updated);
        const postSaveSession = await Session.findById(sessionId).select('questions');
        if (postSaveSession?.questions.some((question) => pendingAtStart.has(question._id.toString()) && question.isEvaluated)) {
            generateReportAsync(sessionId, io, userId || session.user);
        }
    } catch (error) {
        const updated = await Session.findByIdAndUpdate(sessionId, { $set: { reportStatus: 'failed' } }, { new: true });
        console.error(`Report generation failed for ${sessionId}: ${error.message}`);
        pushSocketUpdate(io, userId || updated?.user, sessionId, 'REPORT_FAILED', 'The report could not be generated. You can retry.', updated);
    }
};

const calculateOverallScore = async (sessionId) => {
    const session = await Session.findById(sessionId).select('questions');
    if (!session) return { overallScore: 0, avgTechnical: 0, avgProblemSolving: 0, avgCommunication: 0, avgConfidence: 0 };
    const answered = session.questions.filter((question) => question.status === 'evaluated' && question.isSubmitted);
    if (!answered.length) return { overallScore: 0, avgTechnical: 0, avgProblemSolving: 0, avgCommunication: 0, avgConfidence: 0 };
    const averages = {
        avgTechnical: answered.reduce((sum, q) => sum + (q.technicalScore || 0), 0) / answered.length,
        avgProblemSolving: answered.reduce((sum, q) => sum + (q.problemSolving || 0), 0) / answered.length,
        avgCommunication: answered.reduce((sum, q) => sum + (q.communication || 0), 0) / answered.length,
        avgConfidence: answered.reduce((sum, q) => sum + (q.confidenceScore || 0), 0) / answered.length,
    };
    const perQuestionMeans = answered.map((q) => ((q.technicalScore || 0) + (q.problemSolving || 0) + (q.communication || 0) + (q.confidenceScore || 0)) / 4);
    return {
        overallScore: Math.round(perQuestionMeans.reduce((sum, score) => sum + score, 0) / perQuestionMeans.length),
        ...Object.fromEntries(Object.entries(averages).map(([key, value]) => [key, Math.round(value)])),
    };
};

const refreshScores = async (sessionId) => {
    const metrics = await calculateOverallScore(sessionId);
    const { overallScore, ...skillMetrics } = metrics;
    return Session.findByIdAndUpdate(sessionId, { $set: { overallScore, metrics: skillMetrics } }, { new: true });
};

const transcribeAudio = async (audioFilePath) => {
    const formData = new FormData();
    formData.append('file', fs.createReadStream(audioFilePath), { filename: 'recording.webm', contentType: 'audio/webm' });
    const response = await fetch(`${AI_SERVICE_URL}/transcribe`, {
        method: 'POST',
        body: formData,
        headers: { ...formData.getHeaders(), 'x-internal-key': process.env.INTERNAL_API_KEY || '' },
    });
    if (!response.ok) throw new Error(`Transcription returned ${response.status}: ${await response.text()}`);
    const data = await response.json();
    return String(data.transcription || '').trim();
};

const generateQuestionsForSession = async (session, io) => {
    const userId = session.user;
    try {
        pushSocketUpdate(io, userId, session._id, 'AI_GENERATING_QUESTIONS', `Generating ${session.questionCount} questions for ${session.jobRole || session.role}...`);
        const aiData = await callAiService('/generate-questions', {
            department: session.department,
            job_category: session.jobCategory,
            job_role: session.jobRole || session.role,
            interviewer_designation: session.interviewerDesignation,
            interview_round: session.interviewRound,
            difficulty: session.difficulty || session.level,
            count: Math.min(Number(session.questionCount) || 5, 15),
        });
        const questions = aiData.questions.map((question) => ({
            questionText: typeof question === 'string' ? question : question.questionText,
            questionType: typeof question === 'string' ? 'oral' : question.questionType,
            topic: typeof question === 'string' ? 'General' : question.topic,
            status: 'pending',
        }));
        const ready = await Session.findByIdAndUpdate(session._id, {
            $set: { questions, status: 'in-progress', errorMessage: '' },
        }, { new: true });
        pushSocketUpdate(io, userId, session._id, 'QUESTIONS_READY', 'Questions generated successfully.', ready);
    } catch (error) {
        console.error(`Session question generation failed for ${session._id}: ${error.message}`);
        const failed = await Session.findByIdAndUpdate(session._id, {
            $set: { status: 'failed', errorMessage: 'AI is busy, please retry' },
        }, { new: true });
        pushSocketUpdate(io, userId, session._id, 'GENERATION_FAILED', 'AI is busy, please retry.', failed);
    }
};

const scheduleEvaluationRetry = (sessionId, questionId, attempt, io, userId) => {
    if (attempt > 5) return;
    const timer = setTimeout(() => {
        queueForSession(sessionId, () => processEvaluation(sessionId, questionId, null, attempt, io, userId));
    }, 30000);
    timer.unref?.();
};

const processEvaluation = async (sessionId, questionId, audioFilePath, attempt, io, userId) => {
    let wasSkipped = false;
    try {
        let session = await Session.findById(sessionId);
        if (!session) return;
        let question = session.questions.id(questionId);
        if (!question || question.isEvaluated) return;
        let transcript = question.userAnswerText || '';

        if (audioFilePath) {
            try {
                pushSocketUpdate(io, userId, sessionId, 'TRANSCRIBING', 'Transcribing your voice answer.');
                transcript = await transcribeAudio(audioFilePath);
            } catch (error) {
                console.error(`Transcription failed for question ${questionId}: ${error.message}`);
                transcript = '';
            } finally {
                removeUpload(audioFilePath);
            }
            question = session.questions.id(questionId);
            const hasOtherAnswer = Boolean(question.typedAnswer?.trim() || question.userSubmittedCode?.trim());
            if (!transcript && !hasOtherAnswer) {
                const failed = await updateQuestion(sessionId, questionId, {
                    status: 'failed', isSubmitted: false, isEvaluated: false,
                    failureMessage: 'Voice transcription failed or returned no speech. Please record again.',
                    userAnswerText: '',
                });
                pushSocketUpdate(io, userId, sessionId, 'TRANSCRIPTION_FAILED', 'We could not transcribe that recording. Please record your answer again.', failed);
                return;
            }
            if (transcript) await updateQuestion(sessionId, questionId, { userAnswerText: transcript });
        }

        session = await Session.findById(sessionId);
        if (!session) return;
        question = session.questions.id(questionId);
        if (!question || question.isEvaluated) return;
        const skipped = question.status === 'skipped';
        wasSkipped = skipped;
        pushSocketUpdate(io, userId, sessionId, 'EVALUATING', 'Your answer was received. You can continue the interview.');

        const result = await callAiService('/evaluate', {
            question: question.questionText,
            question_type: question.questionType,
            role: session.jobRole || session.role,
            level: session.difficulty || session.level,
            interviewer_designation: session.interviewerDesignation,
            interview_round: session.interviewRound,
            topic: question.topic,
            user_answer: question.userAnswerText,
            typed_answer: question.typedAnswer,
            user_code: question.userSubmittedCode,
            skipped,
        });

        const updated = await updateQuestion(sessionId, questionId, {
            status: skipped ? 'skipped' : 'evaluated',
            isSubmitted: true,
            isEvaluated: true,
            failureMessage: '',
            topic: result.topic || question.topic,
            ...(skipped ? {} : {
                technicalScore: result.technicalScore,
                problemSolving: result.problemSolving,
                communication: result.communication,
                confidenceScore: result.confidence,
            }),
            reason: result.reason || '',
            improvedAnswer: result.improvedAnswer || '',
            recommendation: result.recommendation || '',
            aiFeedback: result.reason || '',
            idealAnswer: result.improvedAnswer || '',
        });
        const scored = await refreshScores(sessionId);
        pushSocketUpdate(io, userId, sessionId, 'QUESTION_EVALUATED', 'Question feedback is ready.', scored || updated);
        if (scored?.status === 'completed' && ['ready', 'failed'].includes(scored.reportStatus)) {
            generateReportAsync(sessionId, io, userId);
        }
    } catch (error) {
        const nextAttempt = attempt + 1;
        const updated = await updateQuestion(sessionId, questionId, {
            status: wasSkipped ? 'skipped' : 'evaluation-pending',
            isSubmitted: true,
            isEvaluated: false,
            evaluationAttempts: nextAttempt,
            failureMessage: error.message,
        }).catch(() => null);
        console.error(`Evaluation attempt ${nextAttempt} failed for question ${questionId}: ${error.message}`);
        pushSocketUpdate(io, userId, sessionId, 'EVALUATION_PENDING', 'Evaluation is delayed. Your interview can continue; we will retry automatically.', updated);
        if (nextAttempt <= 5) scheduleEvaluationRetry(sessionId, questionId, nextAttempt, io, userId);
    } finally {
        removeUpload(audioFilePath);
    }
};

const createSession = asyncHandler(async (req, res) => {
    const { department, interviewerDesignation } = req.body;
    let { jobRole, role, level, interviewType, count } = req.body;
    const userId = req.user._id;
    if (req.user.role !== 'student') {
        res.status(403);
        throw new Error('Only students can create interview sessions.');
    }
    if (!req.user.profileCompleted) {
        res.status(400);
        throw new Error('Complete your student profile before starting an interview.');
    }

    if (!jobRole && role) {
        jobRole = role;
        const category = jobCategories.find((item) => jobRolesByCategory[item].includes(jobRole));
        req.body.jobCategory = category;
        req.body.interviewerDesignation = interviewerDesignation || 'Senior Software Engineer';
        req.body.interviewRound = req.body.interviewRound || (interviewType === 'coding-mix' ? 'Coding / DSA Round' : 'Technical Interview');
        req.body.difficulty = req.body.difficulty || (level === 'Senior' ? 'Advanced' : level === 'Mid-Level' ? 'Intermediate' : 'Beginner');
    }
    const selected = {
        department: department || req.user.department,
        jobCategory: req.body.jobCategory,
        jobRole,
        interviewerDesignation: req.body.interviewerDesignation,
        interviewRound: req.body.interviewRound,
        difficulty: req.body.difficulty,
        count: Number(count),
    };
    if (!isValidInterview(selected)) {
        res.status(400);
        throw new Error('Interview configuration is invalid. Please check each selection and use 3 to 15 questions.');
    }

    const session = await Session.create({
        user: userId,
        ...selected,
        questionCount: selected.count,
        role: selected.jobRole,
        level: selected.difficulty,
        interviewType: interviewType === 'coding-mix' ? 'coding-mix' : 'oral-only',
        status: 'pending',
        reportStatus: 'pending',
    });
    const io = req.app.get('io');
    res.status(202).json({ message: 'Session created. Generating questions asynchronously...', sessionId: session._id, status: 'processing' });

    generateQuestionsForSession(session, io);
});

const retryQuestionGeneration = asyncHandler(async (req, res) => {
    const session = await Session.findOne({ _id: req.params.id, user: req.user._id, deletedByStudent: { $ne: true } });
    if (!session) {
        res.status(404);
        throw new Error('Session not found or user unauthorized.');
    }
    if (session.status !== 'failed') {
        res.status(409);
        throw new Error('Only a session with failed question generation can be retried.');
    }
    await Session.findByIdAndUpdate(session._id, { $set: { status: 'pending', errorMessage: '', questions: [] } });
    res.status(202).json({ message: 'Question generation retry started.', sessionId: session._id, status: 'processing' });
    generateQuestionsForSession(session, req.app.get('io'));
});

const getSessions = asyncHandler(async (req, res) => {
    const filter = req.user.role === 'tpo' ? {} : { user: req.user._id, deletedByStudent: { $ne: true } };
    const sessions = await Session.find(filter)
        .sort({ createdAt: -1 })
        .select('-questions.userAnswerText -questions.typedAnswer -questions.userSubmittedCode');
    res.json(sessions);
});

const getSessionById = asyncHandler(async (req, res) => {
    const filter = { _id: req.params.id };
    if (req.user.role !== 'tpo') {
        filter.user = req.user._id;
        filter.deletedByStudent = { $ne: true };
    }
    const session = await Session.findOne(filter);
    if (!session) {
        res.status(404);
        throw new Error('Session not found or user unauthorized.');
    }
    res.json(session);
});

const deleteSession = asyncHandler(async (req, res) => {
    const session = await Session.findOneAndUpdate(
        { _id: req.params.id, user: req.user._id, deletedByStudent: { $ne: true } },
        { $set: { deletedByStudent: true, deletedByStudentAt: new Date() } },
        { new: true }
    );
    if (!session) {
        res.status(404);
        throw new Error('Session not found or user unauthorized.');
    }
    res.status(200).json({ id: req.params.id, deletedByStudent: true });
});

const submitAnswer = asyncHandler(async (req, res) => {
    const sessionId = req.params.id;
    const { questionIndex, code, typedAnswer, text } = req.body || {};
    const userId = req.user._id;
    const audioFilePath = req.file ? path.resolve(req.file.path) : null;
    let queued = false;
    try {
        const session = await Session.findOne({ _id: sessionId, user: userId, deletedByStudent: { $ne: true } });
        if (!session) {
            res.status(404);
            throw new Error('Session not found or user unauthorized.');
        }
        const rawQuestionIndex = String(questionIndex ?? '');
        const questionIdx = /^\d+$/.test(rawQuestionIndex) ? Number(rawQuestionIndex) : Number.NaN;
        const question = Number.isSafeInteger(questionIdx) && questionIdx >= 0 ? session.questions[questionIdx] : null;
        if (!question) {
            res.status(400);
            throw new Error(`Question at index ${questionIndex} not found.`);
        }
        if (question.isEvaluated || (question.isSubmitted && question.status !== 'failed')) {
            res.status(409);
            throw new Error('This question has already been submitted.');
        }

        const normalizedText = String(typedAnswer ?? text ?? '').trim();
        const normalizedCode = String(code || '').trim();
        const skipped = !audioFilePath && !normalizedText && !normalizedCode;
        const updated = await updateQuestion(sessionId, question._id, {
            status: skipped ? 'skipped' : 'answered',
            isSubmitted: true,
            isEvaluated: false,
            failureMessage: '',
            evaluationAttempts: 0,
            typedAnswer: normalizedText,
            userSubmittedCode: normalizedCode,
            userAnswerText: '',
        });
        const io = req.app.get('io');
        res.status(202).json({ message: skipped ? 'Question skipped.' : 'Answer received.', status: skipped ? 'skipped' : 'received' });
        queued = true;
        pushSocketUpdate(io, userId, sessionId, 'ANSWER_RECEIVED', skipped ? 'Question skipped.' : 'Answer received. Evaluation will run in the background.', updated);
        queueForSession(sessionId, () => processEvaluation(sessionId, question._id, audioFilePath, 0, io, userId));
    } finally {
        if (!queued) removeUpload(audioFilePath);
    }
});

const waitForEvaluations = async (sessionId, maxWaitMs = 20000) => {
    const startedAt = Date.now();
    while (Date.now() - startedAt < maxWaitMs) {
        const session = await Session.findById(sessionId).select('questions');
        const pending = session?.questions.some((question) =>
            question.isSubmitted && !question.isEvaluated && ['answered', 'skipped', 'evaluation-pending'].includes(question.status)
        );
        if (!pending) return;
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
};

const finalizeSessionAsync = async (sessionId, io, userId) => {
    await waitForEvaluations(sessionId);
    const scores = await calculateOverallScore(sessionId);
    const completed = await Session.findByIdAndUpdate(sessionId, {
        $set: {
            overallScore: scores.overallScore,
            metrics: {
                avgTechnical: scores.avgTechnical,
                avgProblemSolving: scores.avgProblemSolving,
                avgCommunication: scores.avgCommunication,
                avgConfidence: scores.avgConfidence,
            },
            status: 'completed',
        },
    }, { new: true });
    if (!completed) return;
    pushSocketUpdate(io, userId, sessionId, 'SESSION_COMPLETED', 'Interview complete. Your report is being prepared.', completed);
    generateReportAsync(sessionId, io, userId);
};

const endSession = asyncHandler(async (req, res) => {
    const sessionId = req.params.id;
    const userId = req.user._id;
    const session = await Session.findOne({ _id: sessionId, user: userId, deletedByStudent: { $ne: true } });
    if (!session) {
        res.status(404);
        throw new Error('Session not found or user unauthorized.');
    }
    if (session.status === 'completed') {
        res.status(400);
        throw new Error('Session is already completed.');
    }
    if (session.status === 'finalizing') {
        return res.status(202).json({ message: 'Session finalization is already in progress.', sessionId, status: 'finalizing' });
    }

    const unansweredIds = session.questions
        .filter((question) => !question.isSubmitted)
        .map((question) => question._id);
    if (unansweredIds.length) {
        await Session.updateOne(
            { _id: sessionId, user: userId },
            { $set: {
                'questions.$[unanswered].status': 'skipped',
                'questions.$[unanswered].isSubmitted': true,
                'questions.$[unanswered].failureMessage': '',
            } },
            { arrayFilters: [{ 'unanswered.isSubmitted': { $ne: true } }] }
        );
        unansweredIds.forEach((questionId) => {
            queueForSession(sessionId, () => processEvaluation(sessionId, questionId, null, 0, req.app.get('io'), userId));
        });
    }

    const completed = await Session.findByIdAndUpdate(sessionId, {
        $set: {
            status: 'finalizing',
            endTime: new Date(),
            reportStatus: 'generating',
        },
    }, { new: true });
    const io = req.app.get('io');
    res.json({ message: 'Session ended successfully.', session: completed });
    finalizeSessionAsync(sessionId, io, userId).catch((error) => {
        console.error(`Session finalization failed for ${sessionId}: ${error.message}`);
        Session.findByIdAndUpdate(sessionId, { $set: { status: 'completed', reportStatus: 'failed' } }).catch(() => {});
    });
});

const regenerateReport = asyncHandler(async (req, res) => {
    const filter = { _id: req.params.id };
    if (req.user.role !== 'tpo') {
        filter.user = req.user._id;
        filter.deletedByStudent = { $ne: true };
    }
    const session = await Session.findOne(filter);
    if (!session) {
        res.status(404);
        throw new Error('Session not found or user unauthorized.');
    }
    if (session.status !== 'completed') {
        res.status(409);
        throw new Error('The interview must be completed before its report can be regenerated.');
    }
    await Session.findByIdAndUpdate(session._id, { $set: { reportStatus: 'generating' } });
    res.status(202).json({ message: 'Report regeneration started.', reportStatus: 'generating' });
    generateReportAsync(session._id, req.app.get('io'), session.user);
});

export {
    createSession,
    getSessionById,
    getSessions,
    submitAnswer,
    endSession,
    calculateOverallScore,
    deleteSession,
    regenerateReport,
    retryQuestionGeneration,
};
