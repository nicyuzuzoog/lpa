import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { listBranches } from '../controllers/branchController.js';

const router = Router();
router.use(requireAuth);
router.get('/', listBranches);
export default router;
