import { Router } from 'express';
import {
  createTransportEnrollment,
  createTransportPayment,
  deactivateTransportEnrollment,
  listTransportEnrollments,
} from '../controllers/transportController.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';

const router = Router();
router.use(requireAuth);
router.get('/enrollments', requirePermission('transport:read'), listTransportEnrollments);
router.post('/enrollments', requirePermission('transport:manage'), createTransportEnrollment);
router.post('/enrollments/:id/payments', requirePermission('payments:create'), createTransportPayment);
router.delete('/enrollments/:id', requirePermission('transport:manage'), deactivateTransportEnrollment);

export default router;
