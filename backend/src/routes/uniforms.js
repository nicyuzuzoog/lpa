import { Router } from 'express';
import {
  listItems,
  createItem,
  updateItem,
  listReceiptCatalog,
  createReceiptCatalogItem,
  updateReceiptCatalogItem,
  recordStockTransaction,
  listStockTransactions,
  issueToStudent,
  listIssuances,
  getIssuance,
  updateIssuance,
  approveIssuance,
  issueUploadSignature,
  attachIssuanceFile,
  verifyStudent,
  studentUniformBalance,
  distributionReport,
} from '../controllers/uniformController.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';

const router = Router();

router.use(requireAuth);

router.get('/items', requirePermission('uniforms:read'), listItems);
router.post('/items', requirePermission('uniforms:manage'), createItem);
router.put('/items/:id', requirePermission('uniforms:manage'), updateItem);
router.get('/receipt-catalog', requirePermission('uniforms:read'), listReceiptCatalog);
router.post('/receipt-catalog', requirePermission('uniforms:manage'), createReceiptCatalogItem);
router.put('/receipt-catalog/:id', requirePermission('uniforms:manage'), updateReceiptCatalogItem);
router.post('/items/:id/transactions', requirePermission('uniforms:manage'), recordStockTransaction);
router.get('/transactions', requirePermission('uniforms:read'), listStockTransactions);

router.get('/issuances', requirePermission('uniforms:read'), listIssuances);
router.post('/issuances', requirePermission('uniforms:issue'), issueToStudent);
router.get('/issuances/:id', requirePermission('uniforms:read'), getIssuance);
router.put('/issuances/:id', requirePermission('uniforms:issue'), updateIssuance);
router.post('/issuances/:id/approve', requirePermission('uniforms:issue'), approveIssuance);
router.post('/issuances/:id/upload-signature', requirePermission('uniforms:issue'), issueUploadSignature);
router.post('/issuances/:id/attachments', requirePermission('uniforms:issue'), attachIssuanceFile);
router.get('/verification/:id', requirePermission('uniforms:read'), verifyStudent);
router.get('/student-balance/:id', requirePermission('uniforms:read'), studentUniformBalance);
router.get('/distribution', requirePermission('uniforms:read'), distributionReport);

export default router;
