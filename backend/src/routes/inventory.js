import { Router } from 'express';
import {
  listPurchases,
  createPurchase,
  getPurchase,
  updatePurchase,
  approvePurchase,
  purchaseUploadSignature,
  attachPurchaseFile,
} from '../controllers/inventoryController.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';

const router = Router();
router.use(requireAuth);
router.get('/purchases', requirePermission('inventory:read'), listPurchases);
router.post('/purchases', requirePermission('inventory:create'), createPurchase);
router.get('/purchases/:id', requirePermission('inventory:read'), getPurchase);
router.put('/purchases/:id', requirePermission('inventory:create'), updatePurchase);
router.post('/purchases/:id/approve', requirePermission('inventory:approve'), approvePurchase);
router.post('/purchases/:id/upload-signature', requirePermission('inventory:create'), purchaseUploadSignature);
router.post('/purchases/:id/attachments', requirePermission('inventory:create'), attachPurchaseFile);

export default router;
