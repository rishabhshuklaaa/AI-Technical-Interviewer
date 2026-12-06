import express from 'express';
import { getSessions, getSessionById } from '../Controllers/adminController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

// Every admin route requires an authenticated admin.
router.use(protect, authorize('admin'));

router.route('/sessions').get(getSessions);
router.route('/sessions/:id').get(getSessionById);

export default router;