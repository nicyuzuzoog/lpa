import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import InventoryPurchase from '../models/InventoryPurchase.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { parsePagination } from '../utils/sequence.js';
import { branchFilter, withBranch } from '../utils/branch.js';
import { recordAudit } from '../services/auditService.js';
import { cloudinaryInventoryConfig, signCloudinaryUpload } from '../services/cloudinaryService.js';

function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw new ApiError(400, 'Add at least one purchased item');
  return items.map((line) => {
    const name = String(line?.name || '').trim();
    const quantity = Number(line?.quantity);
    const unitPrice = Number(line?.unitPrice);
    if (!name) throw new ApiError(400, 'Enter a name for every purchased item');
    if (!Number.isInteger(quantity) || quantity <= 0) throw new ApiError(400, `Enter a whole-number quantity for ${name}`);
    if (!Number.isInteger(unitPrice) || unitPrice <= 0) throw new ApiError(400, `Enter a valid whole-number price for ${name}`);
    return {
      name,
      description: String(line?.description || '').trim(),
      quantity,
      unitPrice,
      amount: quantity * unitPrice,
    };
  });
}

function populatePurchase(query) {
  return query
    .populate('createdBy', 'fullName username')
    .populate('paidBy', 'fullName username')
    .populate('attachments.uploadedBy', 'fullName username');
}

export const listPurchases = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 50);
  const filter = branchFilter(req);
  if (req.query.status && ['DRAFT', 'PAID'].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.search) {
    const search = String(req.query.search).trim();
    filter.$or = [
      { supplier: new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
      { 'items.name': new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
      { paymentReference: new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
    ];
  }
  const [items, total] = await Promise.all([
    populatePurchase(InventoryPurchase.find(filter).sort({ purchaseDate: -1, createdAt: -1 }).skip(skip).limit(limit)),
    InventoryPurchase.countDocuments(filter),
  ]);
  res.json({ success: true, items, total, page, pages: Math.ceil(total / limit) });
});

export const createPurchase = asyncHandler(async (req, res) => {
  const supplier = String(req.body.supplier || '').trim();
  if (!supplier) throw new ApiError(400, 'Supplier name is required');
  const items = normalizeItems(req.body.items);
  const totalAmount = items.reduce((sum, line) => sum + line.amount, 0);
  const purchaseDate = req.body.purchaseDate ? new Date(req.body.purchaseDate) : new Date();
  if (Number.isNaN(purchaseDate.getTime())) throw new ApiError(400, 'Enter a valid purchase date');
  const item = await InventoryPurchase.create(withBranch(req, {
    supplier,
    purchaseDate,
    items,
    totalAmount,
    notes: String(req.body.notes || '').trim(),
    status: 'DRAFT',
    createdBy: req.user._id,
  }));
  await recordAudit(withBranch(req, {
    user: req.user, action: 'CREATE_INVENTORY_PURCHASE_DRAFT', module: 'INVENTORY',
    recordId: item._id, recordLabel: `${supplier} · ${totalAmount.toLocaleString()} RWF`,
    newValue: { supplier, items, totalAmount, status: item.status },
  }));
  res.status(201).json({ success: true, item: await populatePurchase(InventoryPurchase.findById(item._id)) });
});

export const getPurchase = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Inventory purchase not found');
  const item = await populatePurchase(InventoryPurchase.findOne(branchFilter(req, { _id: req.params.id })));
  if (!item) throw new ApiError(404, 'Inventory purchase not found');
  res.json({ success: true, item });
});

export const updatePurchase = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Inventory purchase not found');
  const doc = await InventoryPurchase.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Inventory purchase not found');
  if (doc.status !== 'DRAFT') throw new ApiError(400, 'A paid inventory purchase cannot be edited');
  const supplier = String(req.body.supplier || '').trim();
  if (!supplier) throw new ApiError(400, 'Supplier name is required');
  const items = normalizeItems(req.body.items);
  const purchaseDate = req.body.purchaseDate ? new Date(req.body.purchaseDate) : doc.purchaseDate;
  if (Number.isNaN(purchaseDate.getTime())) throw new ApiError(400, 'Enter a valid purchase date');
  const before = { supplier: doc.supplier, purchaseDate: doc.purchaseDate, items: doc.items, totalAmount: doc.totalAmount, notes: doc.notes };
  doc.supplier = supplier;
  doc.purchaseDate = purchaseDate;
  doc.items = items;
  doc.totalAmount = items.reduce((sum, line) => sum + line.amount, 0);
  doc.notes = String(req.body.notes || '').trim();
  await doc.save();
  await recordAudit(withBranch(req, {
    user: req.user, action: 'UPDATE_INVENTORY_PURCHASE_DRAFT', module: 'INVENTORY',
    recordId: doc._id, recordLabel: `${supplier} · ${doc.totalAmount.toLocaleString()} RWF`,
    oldValue: before, newValue: { supplier, purchaseDate, items, totalAmount: doc.totalAmount, notes: doc.notes },
  }));
  res.json({ success: true, item: await populatePurchase(InventoryPurchase.findById(doc._id)) });
});

export const approvePurchase = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Inventory purchase not found');
  const doc = await InventoryPurchase.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Inventory purchase not found');
  if (doc.status !== 'DRAFT') throw new ApiError(400, 'This inventory purchase is already marked as paid');
  const paidAmount = Number(req.body.paidAmount);
  if (!Number.isInteger(paidAmount) || paidAmount !== doc.totalAmount) {
    throw new ApiError(400, `Paid amount must equal the purchase total (${doc.totalAmount.toLocaleString()} RWF)`);
  }
  const paymentMethod = String(req.body.paymentMethod || '').toUpperCase();
  if (!['CASH', 'BANK', 'MOMO', 'CHEQUE', 'OTHER'].includes(paymentMethod)) throw new ApiError(400, 'Select a valid payment method');
  const paidAt = req.body.paidAt ? new Date(req.body.paidAt) : new Date();
  if (Number.isNaN(paidAt.getTime())) throw new ApiError(400, 'Enter a valid payment date');
  doc.status = 'PAID';
  doc.paidAmount = paidAmount;
  doc.paymentMethod = paymentMethod;
  doc.paymentReference = String(req.body.paymentReference || '').trim();
  doc.paidAt = paidAt;
  doc.paidBy = req.user._id;
  await doc.save();
  await recordAudit(withBranch(req, {
    user: req.user, action: 'APPROVE_INVENTORY_PURCHASE_PAYMENT', module: 'INVENTORY',
    recordId: doc._id, recordLabel: `${doc.supplier} · ${doc.totalAmount.toLocaleString()} RWF`,
    newValue: { status: doc.status, paidAmount, paymentMethod, paymentReference: doc.paymentReference, paidAt },
  }));
  res.json({ success: true, item: await populatePurchase(InventoryPurchase.findById(doc._id)) });
});

export const purchaseUploadSignature = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Inventory purchase not found');
  const doc = await InventoryPurchase.findOne(branchFilter(req, { _id: req.params.id })).select('_id');
  if (!doc) throw new ApiError(404, 'Inventory purchase not found');
  const types = { 'image/png': ['png', 'image'], 'application/pdf': ['pdf', 'raw'] };
  const file = types[String(req.body.contentType || '').toLowerCase()];
  if (!file) throw new ApiError(400, 'Only PDF and PNG receipt files are supported');
  const { cloudName, apiKey, apiSecret, folder } = cloudinaryInventoryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `inventory-${doc._id}-${timestamp}-${randomBytes(4).toString('hex')}`;
  const params = { folder, public_id: publicId, timestamp };
  res.json({ success: true, upload: {
    cloudName, apiKey, folder, publicId, timestamp, resourceType: file[1], format: file[0],
    signature: signCloudinaryUpload(params, apiSecret),
  } });
});

export const attachPurchaseFile = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Inventory purchase not found');
  const { cloudinaryPublicId, url, resourceType, format, originalName, bytes } = req.body;
  if (!['image', 'raw'].includes(resourceType) || !['png', 'pdf'].includes(format)) throw new ApiError(400, 'Unsupported inventory receipt file type');
  if ((format === 'png' && resourceType !== 'image') || (format === 'pdf' && resourceType !== 'raw')) throw new ApiError(400, 'Receipt file type does not match its format');
  if (!Number.isFinite(Number(bytes)) || Number(bytes) <= 0 || Number(bytes) > 8_000_000) throw new ApiError(400, 'Receipt file must be smaller than 8 MB');
  const { cloudName } = cloudinaryInventoryConfig();
  const expectedPrefix = `inventory-${req.params.id}-`;
  const escapedCloud = cloudName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const publicIdFile = String(cloudinaryPublicId || '').split('/').pop();
  if (!publicIdFile.startsWith(expectedPrefix) || !new RegExp(`^https://res\\.cloudinary\\.com/${escapedCloud}/(?:image|raw)/upload/`).test(String(url || ''))) {
    throw new ApiError(400, 'Cloudinary inventory receipt file could not be verified');
  }
  const doc = await InventoryPurchase.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Inventory purchase not found');
  if (doc.attachments.some((attachment) => attachment.cloudinaryPublicId === cloudinaryPublicId)) return res.json({ success: true, item: doc });
  doc.attachments.push({
    cloudinaryPublicId, url, resourceType, format,
    originalName: String(originalName || `inventory-receipt.${format}`).slice(0, 180),
    bytes: Number(bytes), uploadedBy: req.user._id,
  });
  await doc.save();
  await recordAudit(withBranch(req, {
    user: req.user, action: 'ATTACH_INVENTORY_PURCHASE_RECEIPT', module: 'INVENTORY',
    recordId: doc._id, recordLabel: doc.attachments.at(-1).originalName,
    newValue: { format, bytes: Number(bytes) },
  }));
  res.status(201).json({ success: true, item: await populatePurchase(InventoryPurchase.findById(doc._id)) });
});
