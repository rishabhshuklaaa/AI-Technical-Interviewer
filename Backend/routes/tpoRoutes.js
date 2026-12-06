import express from 'express';
import { protect, authorize } from '../middleware/authMiddleware.js';
import {
    getOverview,
    getReadiness,
    getDepartments,
    getSkills,
    getSkillsInsights,
    getStudents,
    getStudentDetail,
    deleteStudent,
    deleteTpoSession,
    getSessions,
    getSessionById,
} from '../Controllers/tpoController.js';

const router = express.Router();
router.use(protect, authorize('tpo'));

router.get('/overview', getOverview);
router.get('/readiness', getReadiness);
router.get('/departments', getDepartments);
router.get('/skills', getSkills);
router.get('/skills/insights', getSkillsInsights);
router.get('/students', getStudents);
router.get('/students/:id', getStudentDetail);
router.delete('/students/:id', deleteStudent);
router.get('/sessions', getSessions);
router.get('/sessions/:id', getSessionById);
router.delete('/sessions/:id', deleteTpoSession);

export default router;
