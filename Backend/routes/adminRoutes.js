import express from 'express';
import { getSessions, getSessionById } from '../Controllers/adminController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

// Legacy route alias; new clients should use /api/tpo.
router.use(protect, authorize('tpo'));

router.route('/sessions').get(getSessions);
router.route('/sessions/:id').get(getSessionById);

export default router;
