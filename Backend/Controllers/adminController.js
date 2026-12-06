import asyncHandler from 'express-async-handler';
import Session from '../models/SessionModel.js';

// @desc    List all interview sessions (TPO dashboard table)
// @route   GET /api/tpo/sessions (also available at /api/admin/sessions)
// @access  Private/TPO
// @query   status, role (job-role, case-insensitive), page, limit
const getSessions = asyncHandler(async (req, res) => {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.status) {
        filter.status = req.query.status;
    }
    // "role" remains the legacy job-role query parameter.
    if (req.query.role) {
        filter.$or = [
            { jobRole: { $regex: req.query.role, $options: 'i' } },
            { role: { $regex: req.query.role, $options: 'i' } },
        ];
    }

    const total = await Session.countDocuments(filter);
    const sessions = await Session.find(filter)
        .populate('user', 'name email')   // candidate name + email for the table
        .select('-questions')             // drop heavy questions[] from the list view
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit);

    res.json({
        sessions,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
        total,
    });
});

// @desc    Get a single session (full report, any candidate)
// @route   GET /api/tpo/sessions/:id
// @access  Private/TPO
const getSessionById = asyncHandler(async (req, res) => {
    const session = await Session.findById(req.params.id)
        .populate('user', 'name email preferredRole');
    if (!session) {
        res.status(404);
        throw new Error('Session not found');
    }
    res.json(session);
});

export { getSessions, getSessionById };
