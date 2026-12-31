import mongoose from 'mongoose';
import UniformItem from '../models/UniformItem.js';
import UniformCatalogItem from '../models/UniformCatalogItem.js';
import UniformStockTransaction from '../models/UniformStockTransaction.js';
import UniformIssuance from '../models/UniformIssuance.js';
import UniformEntitlement from '../models/UniformEntitlement.js';
import Payment from '../models/Payment.js';
import Student from '../models/Student.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { parsePagination } from '../utils/sequence.js';
import { recordAudit, diffObjects } from '../services/auditService.js';
import { notify } from '../services/notificationService.js';
import { branchFilter, withBranch } from '../utils/branch.js';
import { escapeRegex } from '../utils/regex.js';
import { cloudinaryReceiptConfig, signCloudinaryUpload } from '../services/cloudinaryService.js';

async function stockTx({ uniformItem, type, quantity, date, reason = '' }, req) {
  const user = req.user;
  const qty = Number(quantity) || 0;
  if (!Number.isInteger(qty) || qty <= 0) throw new ApiError(400, 'Quantity must be a positive whole number');

  if (type === 'RECEIVED') uniformItem.quantityReceived += qty;
  else if (type === 'ISSUED') {
    if (qty > uniformItem.quantityRemaining) {
      throw new ApiError(400, `Insufficient stock. Available: ${uniformItem.quantityRemaining}`);
    }
    uniformItem.quantityIssued += qty;
  } else if (type === 'RETURNED') uniformItem.quantityReturned += qty;
  else if (type === 'DAMAGED') {
    if (qty > uniformItem.quantityRemaining) throw new ApiError(400, 'Quantity exceeds available stock');
    uniformItem.quantityDamaged += qty;
  } else if (type === 'LOST') {
    if (qty > uniformItem.quantityRemaining) throw new ApiError(400, 'Quantity exceeds available stock');
    uniformItem.quantityDamaged += qty;
  } else throw new ApiError(400, 'Invalid transaction type');

  await uniformItem.save();

  const tx = await UniformStockTransaction.create(withBranch(req, {
    uniformItem: uniformItem._id,
    type,
    quantity: qty,
    balanceAfter: uniformItem.quantityRemaining,
    date: date || new Date(),
    reason,
    performedBy: user._id,
  }));

  if (uniformItem.quantityRemaining <= uniformItem.minimumStockLevel && uniformItem.minimumStockLevel > 0) {
    await notify(withBranch(req, {
      title: 'Low uniform stock',
      message: `${uniformItem.name} (${uniformItem.size}) is low: ${uniformItem.quantityRemaining} remaining`,
      type: 'UNIFORM',
      relatedRecord: { module: 'uniforms', id: String(uniformItem._id) },
      createdBy: user._id,
      audienceRoles: ['SUPER_ADMIN', 'ACCOUNTANT'],
    }));
  }
  return tx;
}

async function normalizeReceiptItems(items, req) {
  return Promise.all(items.map(async (line) => {
    const catalogId = line?.catalogItem;
    if (catalogId && !mongoose.isValidObjectId(catalogId)) throw new ApiError(400, 'Select a valid uniform catalog part');
    const catalogItem = catalogId
      ? await UniformCatalogItem.findOne(branchFilter(req, { _id: catalogId, status: 'ACTIVE' }))
      : null;
    if (catalogId && !catalogItem) throw new ApiError(400, 'A selected uniform part is no longer active');
    const name = String(line?.name || catalogItem?.name || '').trim();
    const quantity = Number(line?.quantity ?? line?.qty ?? 1);
    const savedUnitPrice = Number(line?.unitPrice ?? line?.price);
    const legacyAmountPrice = Number(line?.amount) / quantity;
    const unitPrice = catalogItem
      ? catalogItem.price
      : (Number.isInteger(savedUnitPrice) && savedUnitPrice > 0 ? savedUnitPrice : legacyAmountPrice);
    if (!name) throw new ApiError(400, 'Enter a name for every uniform receipt item');
    if (!Number.isInteger(quantity) || quantity <= 0) throw new ApiError(400, `Quantity for ${name} must be a positive whole number`);
    if (!Number.isInteger(unitPrice) || unitPrice <= 0) throw new ApiError(400, `Enter a valid whole-number price for ${name}`);
    return {
      uniformItem: mongoose.isValidObjectId(line?.uniformItem) ? line.uniformItem : null,
      catalogItem: catalogItem?._id || null,
      name,
      size: String(line?.size || catalogItem?.size || '').trim(),
      gender: String(line?.gender || catalogItem?.gender || '').trim(),
      quantity,
      unitPrice,
      amount: quantity * unitPrice,
    };
  }));
}

export const listItems = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 50);
  const filter = branchFilter(req);
  if (req.query.search) filter.name = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
  if (req.query.gender) filter.gender = req.query.gender;
  if (req.query.size) filter.size = req.query.size;
  if (req.query.status) filter.status = req.query.status;

  const [items, total] = await Promise.all([
    UniformItem.find(filter).sort({ name: 1, size: 1 }).skip(skip).limit(limit),
    UniformItem.countDocuments(filter),
  ]);
  res.json({ success: true, items, total, page, pages: Math.ceil(total / limit) });
});

export const createItem = asyncHandler(async (req, res) => {
  const { name, gender, size, price, quantityReceived, minimumStockLevel, unitCost, status } = req.body;
  if (!name) throw new ApiError(400, 'Item name is required');
  if (price === undefined || Number(price) < 0) throw new ApiError(400, 'A valid price is required');

  const doc = await UniformItem.create(withBranch(req, {
    name,
    gender: gender || 'UNISEX',
    size: size || 'FREE',
    price: Number(price),
    quantityReceived: Number(quantityReceived) || 0,
    minimumStockLevel: Number(minimumStockLevel) || 0,
    unitCost: Number(unitCost) || 0,
    status,
  }));

  if (doc.quantityReceived > 0) {
    await UniformStockTransaction.create(withBranch(req, {
      uniformItem: doc._id,
      type: 'RECEIVED',
      quantity: doc.quantityReceived,
      balanceAfter: doc.quantityRemaining,
      reason: 'Opening stock',
      performedBy: req.user._id,
    }));
  }

  await recordAudit(withBranch(req, { user: req.user, action: 'CREATE', module: 'UNIFORMS', recordId: doc._id, recordLabel: `${doc.name} (${doc.size})`, newValue: doc.toObject() }));
  res.status(201).json({ success: true, item: doc });
});

export const updateItem = asyncHandler(async (req, res) => {
  const doc = await UniformItem.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Uniform item not found');
  const before = doc.toObject();

  const allowed = ['name', 'gender', 'size', 'price', 'minimumStockLevel', 'unitCost', 'status'];
  for (const key of allowed) if (req.body[key] !== undefined) doc[key] = req.body[key];

  await doc.save();
  const changes = diffObjects(before, doc.toObject(), allowed);
  if (changes) {
    await recordAudit(withBranch(req, {
      user: req.user,
      action: 'UPDATE',
      module: 'UNIFORMS',
      recordId: doc._id,
      recordLabel: `${doc.name} (${doc.size})`,
      oldValue: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.from])),
      newValue: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.to])),
      reason: req.body.reason || '',
    }));
  }
  res.json({ success: true, item: doc });
});

export const listReceiptCatalog = asyncHandler(async (req, res) => {
  const filter = branchFilter(req);
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) filter.name = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
  const items = await UniformCatalogItem.find(filter).sort({ status: 1, name: 1, size: 1 });
  res.json({ success: true, items });
});

export const createReceiptCatalogItem = asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const price = Number(req.body.price);
  if (!name) throw new ApiError(400, 'Uniform part name is required');
  if (!Number.isInteger(price) || price <= 0) throw new ApiError(400, 'Enter a whole-number price greater than zero');
  const gender = String(req.body.gender || 'UNISEX').toUpperCase();
  if (!['BOYS', 'GIRLS', 'UNISEX'].includes(gender)) throw new ApiError(400, 'Select a valid uniform part audience');
  const item = await UniformCatalogItem.create(withBranch(req, {
    name, gender, size: String(req.body.size || 'FREE').trim() || 'FREE', price,
    status: req.body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE', createdBy: req.user._id,
  }));
  await recordAudit(withBranch(req, { user: req.user, action: 'CREATE', module: 'UNIFORM_CATALOG', recordId: item._id, recordLabel: `${item.name} (${item.size})`, newValue: item.toObject() }));
  res.status(201).json({ success: true, item });
});

export const updateReceiptCatalogItem = asyncHandler(async (req, res) => {
  const item = await UniformCatalogItem.findOne(branchFilter(req, { _id: req.params.id }));
  if (!item) throw new ApiError(404, 'Uniform receipt part not found');
  const before = item.toObject();
  if (req.body.name !== undefined) item.name = String(req.body.name).trim();
  if (req.body.gender !== undefined) {
    const gender = String(req.body.gender).toUpperCase();
    if (!['BOYS', 'GIRLS', 'UNISEX'].includes(gender)) throw new ApiError(400, 'Select a valid uniform part audience');
    item.gender = gender;
  }
  if (req.body.size !== undefined) item.size = String(req.body.size).trim() || 'FREE';
  if (req.body.price !== undefined) {
    const price = Number(req.body.price);
    if (!Number.isInteger(price) || price <= 0) throw new ApiError(400, 'Enter a whole-number price greater than zero');
    item.price = price;
  }
  if (req.body.status !== undefined) {
    if (!['ACTIVE', 'INACTIVE'].includes(req.body.status)) throw new ApiError(400, 'Select a valid uniform part status');
    item.status = req.body.status;
  }
  await item.save();
  const changes = diffObjects(before, item.toObject(), ['name', 'gender', 'size', 'price', 'status']);
  if (changes) await recordAudit(withBranch(req, {
    user: req.user, action: 'UPDATE', module: 'UNIFORM_CATALOG', recordId: item._id,
    recordLabel: `${item.name} (${item.size})`,
    oldValue: Object.fromEntries(Object.entries(changes).map(([key, value]) => [key, value.from])),
    newValue: Object.fromEntries(Object.entries(changes).map(([key, value]) => [key, value.to])),
  }));
  res.json({ success: true, item });
});

export const recordStockTransaction = asyncHandler(async (req, res) => {
  const item = await UniformItem.findOne(branchFilter(req, { _id: req.params.id }));
  if (!item) throw new ApiError(404, 'Uniform item not found');

  const { type, quantity, date, reason } = req.body;
  if (type === 'ISSUED') throw new ApiError(400, 'Use the uniform distribution page to issue uniforms to students');

  const tx = await stockTx({ uniformItem: item, type, quantity, date, reason }, req);
  await recordAudit(withBranch(req, {
    user: req.user,
    action: type,
    module: 'UNIFORMS',
    recordId: item._id,
    recordLabel: `${item.name} (${item.size}) x${tx.quantity}`,
    oldValue: { stock: tx.balanceAfter - (type === 'RECEIVED' ? tx.quantity : -tx.quantity) },
    newValue: { stock: tx.balanceAfter },
    reason: reason || '',
  }));
  res.status(201).json({ success: true, item, transaction: tx });
});

export const listStockTransactions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 30);
  const filter = branchFilter(req);
  if (req.query.uniformItem) filter.uniformItem = req.query.uniformItem;
  if (req.query.type) filter.type = req.query.type;

  const [items, total] = await Promise.all([
    UniformStockTransaction.find(filter)
      .populate({ path: 'uniformItem', select: 'name size gender' })
      .populate('performedBy', 'fullName username role')
      .sort('-date')
      .skip(skip)
      .limit(limit),
    UniformStockTransaction.countDocuments(filter),
  ]);
  res.json({ success: true, items, total, page, pages: Math.ceil(total / limit) });
});

export const issueToStudent = asyncHandler(async (req, res) => {
  const { student: studentRef, academicYear, term, items, notes, saveAsDraft = false } = req.body;
  if (!studentRef || !Array.isArray(items) || !items.length) throw new ApiError(400, 'Student and at least one item are required');
  if (!mongoose.isValidObjectId(studentRef)) throw new ApiError(400, 'Invalid student identifier');

  const student = await Student.findOne(branchFilter(req, { _id: studentRef })).populate('class', 'name').populate('academicYear', 'name terms');
  if (!student) throw new ApiError(404, 'This student does not exist');
  if (!student.academicYear) throw new ApiError(400, 'This student has no valid academic year');

  const yearId = academicYear || student.academicYear._id;
  const activeTerm = student.academicYear.terms?.find((item) => item.status === 'ACTIVE')?.name;
  const termName = term || activeTerm || student.term || req.body.term;
  if (!termName) throw new ApiError(400, 'Term is required');
  if (String(yearId) !== String(student.academicYear._id)) {
    throw new ApiError(400, 'Uniform issuance must match the student academic year');
  }
  if (!(student.academicYear.terms || []).some((item) => item.name === termName)) {
    throw new ApiError(400, 'Term does not belong to the student academic year');
  }

  const lineItems = await normalizeReceiptItems(items, req);

  const totalAmount = lineItems.reduce((a, it) => a + it.amount, 0);
  const paidAgg = await Payment.aggregate([
    { $match: branchFilter(req, { student: student._id, academicYear: yearId, term: termName, feeType: 'UNIFORM', status: 'ACTIVE' }) },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const uniformPaid = paidAgg[0]?.total || 0;
  const priorIssuances = await UniformIssuance.find(branchFilter(req, {
    student: student._id, academicYear: yearId, term: termName, status: { $in: ['ISSUED', 'PARTIALLY_RETURNED'] },
  })).select('items.amount');
  const alreadyAllocated = priorIssuances.reduce((sum, receipt) => sum + receipt.items.reduce((lineSum, line) => lineSum + Number(line.amount || 0), 0), 0);
  const availableForReceipt = Math.max(0, uniformPaid - alreadyAllocated);
  if (!saveAsDraft && totalAmount !== availableForReceipt) {
    throw new ApiError(400, `Receipt total must match the available uniform payment (${availableForReceipt.toLocaleString()} RWF)`);
  }

  const doc = await UniformIssuance.create(withBranch(req, {
    student: student._id,
    academicYear: yearId,
    term: termName,
    items: lineItems,
    notes: notes || '',
    issuedBy: req.user._id,
    status: saveAsDraft ? 'DRAFT' : 'ISSUED',
    approvedBy: saveAsDraft ? null : req.user._id,
    approvedAt: saveAsDraft ? null : new Date(),
  }));

  await recordAudit(withBranch(req, {
    user: req.user,
    action: saveAsDraft ? 'SAVE_UNIFORM_DRAFT' : 'ISSUE_UNIFORMS',
    module: 'UNIFORMS',
    recordId: doc._id,
    recordLabel: `${student.studentId} - ${student.firstName} ${student.lastName}`,
    newValue: { items: lineItems.map((l) => `${l.name}${l.size ? ` (${l.size})` : ''} x${l.quantity} @ ${l.unitPrice}`), totalAmount },
  }));

  if (!saveAsDraft) {
    await notify(withBranch(req, {
      title: 'Uniforms issued',
      message: `Uniforms issued to ${student.firstName} ${student.lastName} (${student.studentId})`,
      type: 'UNIFORM',
      relatedRecord: { module: 'uniforms', id: String(doc._id) },
      createdBy: req.user._id,
      audienceRoles: ['SUPER_ADMIN', 'ACCOUNTANT'],
    }));
  }

  const populated = await doc.populate('issuedBy', 'fullName username');
  res.status(201).json({ success: true, item: populated, uniformPaid, availableForReceipt });
});

export const listIssuances = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = branchFilter(req);
  if (req.query.student) filter.student = req.query.student;
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.term) filter.term = req.query.term;
  if (req.query.status) filter.status = req.query.status;

  const [items, total] = await Promise.all([
    UniformIssuance.find(filter)
      .populate({ path: 'student', select: 'studentId firstName lastName class' })
      .populate('academicYear', 'name')
      .populate('issuedBy', 'fullName username')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit),
    UniformIssuance.countDocuments(filter),
  ]);
  res.json({ success: true, items, total, page, pages: Math.ceil(total / limit) });
});

// Paid vs issued verification for one student.
export const verifyStudent = asyncHandler(async (req, res) => {
  const student = await Student.findOne(branchFilter(req, { _id: req.params.id }))
    .populate('class', 'name')
    .populate('academicYear', 'name');
  if (!student) throw new ApiError(404, 'Student not found');
  if (!student.academicYear) throw new ApiError(400, 'This student has no valid academic year');

  const [packageItems, entitlements, issuances] = await Promise.all([
    UniformItem.find(branchFilter(req, { status: 'ACTIVE' })).sort({ createdAt: 1 }),
    UniformEntitlement.find(branchFilter(req, { student: student._id, academicYear: student.academicYear._id, term: student.term })),
    UniformIssuance.find(branchFilter(req, { student: student._id, academicYear: student.academicYear._id, term: student.term, status: { $in: ['ISSUED', 'PARTIALLY_RETURNED'] } })).sort('-createdAt'),
  ]);

  const entByItem = new Map(entitlements.map((e) => [String(e.uniformItem), e]));
  const issuedMap = new Map();
  for (const iss of issuances) {
    if (iss.status === 'RETURNED') continue;
    for (const line of iss.items) {
      const key = String(line.uniformItem);
      issuedMap.set(key, (issuedMap.get(key) || 0) + line.quantity);
    }
  }

  const rows = packageItems.map((item) => {
    const ent = entByItem.get(String(item._id));
    const issuedQty = issuedMap.get(String(item._id)) || 0;
    return {
      uniformItem: item._id,
      name: item.name,
      size: item.size,
      gender: item.gender,
      required: true,
      price: item.price,
      paid: !!ent,
      paidAmount: ent?.amountCovered || 0,
      paidStatus: ent ? ent.status : 'NOT_PAID',
      issued: issuedQty > 0,
      issuedQuantity: issuedQty,
      stockRemaining: item.quantityRemaining,
    };
  });

  const totals = rows.reduce(
    (acc, r) => ({
      required: acc.required + 1,
      paid: acc.paid + (r.paid ? 1 : 0),
      issued: acc.issued + (r.issued ? 1 : 0),
      notIssued: acc.notIssued + (r.paid && !r.issued ? 1 : 0),
      expectedValue: acc.expectedValue + r.price,
      paidValue: acc.paidValue + r.paidAmount,
    }),
    { required: 0, paid: 0, issued: 0, notIssued: 0, expectedValue: 0, paidValue: 0 }
  );

  res.json({ success: true, student, rows, totals, issuances });
});

// Uniform payments vs remaining balance for one student (uniform is optional — a student
// may buy none, one part, or the whole package).
export const studentUniformBalance = asyncHandler(async (req, res) => {
  const student = await Student.findOne(branchFilter(req, { _id: req.params.id }))
    .populate('class', 'name')
    .populate('academicYear', 'name terms');
  if (!student) throw new ApiError(404, 'Student not found');
  if (!student.academicYear) throw new ApiError(400, 'This student has no valid academic year');

  const academicYearId = student.academicYear?._id || student.academicYear;
  const term = req.query.term || student.academicYear.terms?.find((item) => item.status === 'ACTIVE')?.name || student.term;
  if (term && !(student.academicYear.terms || []).some((item) => item.name === term)) {
    throw new ApiError(400, 'Term does not belong to the student academic year');
  }

  const [items, entitlements, paidAgg, issuances] = await Promise.all([
    UniformItem.find(branchFilter(req, { status: 'ACTIVE' })).sort({ createdAt: 1, _id: 1 }),
    UniformEntitlement.find(branchFilter(req, { student: student._id, academicYear: academicYearId, term })),
    Payment.aggregate([
      { $match: branchFilter(req, { student: student._id, academicYear: academicYearId, term, feeType: 'UNIFORM', status: 'ACTIVE' }) },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    UniformIssuance.find(branchFilter(req, { student: student._id, academicYear: academicYearId, term, status: { $in: ['ISSUED', 'PARTIALLY_RETURNED'] } })).select('items.amount'),
  ]);

  const paid = paidAgg[0]?.total || 0;
  const issuedValue = issuances.reduce((sum, receipt) => sum + receipt.items.reduce((lineSum, line) => lineSum + Number(line.amount || 0), 0), 0);
  const availableForReceipt = Math.max(0, paid - issuedValue);
  const packageTotal = items.reduce((a, i) => a + i.price, 0);
  const remaining = Math.max(0, packageTotal - paid);

  const entByItem = new Map(entitlements.map((e) => [String(e.uniformItem), e]));
  const rows = items.map((item) => {
    const ent = entByItem.get(String(item._id));
    const covered = ent?.amountCovered || 0;
    return {
      uniformItem: item._id,
      name: item.name,
      size: item.size,
      gender: item.gender,
      price: item.price,
      covered,
      itemRemaining: Math.max(0, item.price - covered),
      status: covered <= 0 ? 'NOT_PAID' : covered >= item.price ? 'PAID' : 'PARTIAL',
    };
  });

  res.json({
    success: true,
    student,
    term,
    packageTotal,
    paid,
    issuedValue,
    availableForReceipt,
    remaining,
    overpaid: Math.max(0, paid - packageTotal),
    items: rows,
  });
});

export const distributionReport = asyncHandler(async (req, res) => {
  const filter = branchFilter(req);
  if (req.query.academicYear) filter.academicYear = new mongoose.Types.ObjectId(req.query.academicYear);
  if (req.query.term) filter.term = req.query.term;

  const [packageItems, entAgg, issAgg] = await Promise.all([
    UniformItem.find(branchFilter(req, { status: 'ACTIVE' })),
    UniformEntitlement.aggregate([
      ...(Object.keys(filter).length ? [{ $match: filter }] : []),
      { $group: { _id: '$uniformItem', paidCount: { $sum: 1 }, paidValue: { $sum: '$amountCovered' } } },
    ]),
    UniformIssuance.aggregate([
      { $match: { ...filter, status: { $in: ['ISSUED', 'PARTIALLY_RETURNED'] } } },
      { $unwind: '$items' },
      { $group: { _id: '$items.uniformItem', issuedQty: { $sum: '$items.quantity' } } },
    ]),
  ]);

  const entMap = new Map(entAgg.map((e) => [String(e._id), e]));
  const issMap = new Map(issAgg.map((e) => [String(e._id), e]));

  const rows = packageItems.map((item) => {
    const ent = entMap.get(String(item._id));
    const iss = issMap.get(String(item._id));
    const paid = ent?.paidCount || 0;
    const issued = iss?.issuedQty || 0;
    return {
      name: item.name,
      size: item.size,
      gender: item.gender,
      price: item.price,
      paidCount: paid,
      paidValue: ent?.paidValue || 0,
      issuedQuantity: issued,
      notIssued: Math.max(0, paid - issued),
      stockRemaining: item.quantityRemaining,
      quantityReceived: item.quantityReceived,
      quantityIssued: item.quantityIssued,
    };
  });

  const bySize = {};
  const byGender = {};
  for (const r of rows) {
    bySize[r.size] = (bySize[r.size] || 0) + r.stockRemaining;
    byGender[r.gender] = (byGender[r.gender] || 0) + r.stockRemaining;
  }

  res.json({
    success: true,
    rows,
    bySize,
    byGender,
    totals: {
      paid: rows.reduce((a, r) => a + r.paidCount, 0),
      issued: rows.reduce((a, r) => a + r.issuedQuantity, 0),
      notIssued: rows.reduce((a, r) => a + r.notIssued, 0),
      stockRemaining: rows.reduce((a, r) => a + r.stockRemaining, 0),
      paidValue: rows.reduce((a, r) => a + r.paidValue, 0),
    },
  });
});


export const getIssuance = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Uniform issuance not found');
  const doc = await UniformIssuance.findOne(branchFilter(req, { _id: req.params.id }))
    .populate({ path: 'student', select: 'studentId firstName lastName class gender motherPhone fatherPhone' , populate: { path: 'class', select: 'name' } })
    .populate('academicYear', 'name')
    .populate('issuedBy approvedBy', 'fullName username role');
  if (!doc) throw new ApiError(404, 'Uniform issuance not found');

  const paidAgg = await Payment.aggregate([
    { $match: branchFilter(req, { student: doc.student?._id || doc.student, academicYear: doc.academicYear?._id || doc.academicYear, term: doc.term, feeType: 'UNIFORM', status: 'ACTIVE' }) },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const uniformPaid = paidAgg[0]?.total || 0;
  const totalAmount = (doc.items || []).reduce((a, it) => a + Number(it.amount || 0), 0);
  const otherIssuances = await UniformIssuance.find(branchFilter(req, {
    _id: { $ne: doc._id }, student: doc.student?._id || doc.student,
    academicYear: doc.academicYear?._id || doc.academicYear, term: doc.term, status: { $in: ['ISSUED', 'PARTIALLY_RETURNED'] },
  })).select('items.amount');
  const allocatedElsewhere = otherIssuances.reduce((sum, receipt) => sum + receipt.items.reduce((lineSum, line) => lineSum + Number(line.amount || 0), 0), 0);
  res.json({
    success: true,
    item: doc,
    uniformPaid,
    totalAmount,
    availableForReceipt: Math.max(0, uniformPaid - allocatedElsewhere),
    remainingPaid: Math.max(0, uniformPaid - allocatedElsewhere - totalAmount),
  });
});

export const approveIssuance = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Uniform receipt not found');
  const doc = await UniformIssuance.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Uniform receipt not found');
  if (doc.status !== 'DRAFT') throw new ApiError(400, 'Only a saved draft can be approved');

  const [paidAgg, otherIssuances] = await Promise.all([
    Payment.aggregate([
      { $match: branchFilter(req, { student: doc.student, academicYear: doc.academicYear, term: doc.term, feeType: 'UNIFORM', status: 'ACTIVE' }) },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    UniformIssuance.find(branchFilter(req, {
      _id: { $ne: doc._id }, student: doc.student, academicYear: doc.academicYear,
      term: doc.term, status: { $in: ['ISSUED', 'PARTIALLY_RETURNED'] },
    })).select('items.amount'),
  ]);
  const uniformPaid = paidAgg[0]?.total || 0;
  const allocatedElsewhere = otherIssuances.reduce((sum, receipt) => sum + receipt.items.reduce((lineSum, line) => lineSum + Number(line.amount || 0), 0), 0);
  const availableForReceipt = Math.max(0, uniformPaid - allocatedElsewhere);
  const totalAmount = doc.items.reduce((sum, line) => sum + Number(line.amount || 0), 0);
  if (totalAmount !== availableForReceipt) {
    throw new ApiError(400, `Receipt total must match the available uniform payment (${availableForReceipt.toLocaleString()} RWF)`);
  }

  doc.status = 'ISSUED';
  doc.approvedBy = req.user._id;
  doc.approvedAt = new Date();
  await doc.save();
  await recordAudit(withBranch(req, {
    user: req.user, action: 'APPROVE_UNIFORM_RECEIPT', module: 'UNIFORMS', recordId: doc._id,
    recordLabel: `Uniform receipt for ${doc.student}`, newValue: { status: doc.status, totalAmount },
  }));
  await notify(withBranch(req, {
    title: 'Uniform receipt approved',
    message: `A uniform receipt was approved for ${doc.student}`,
    type: 'UNIFORM', relatedRecord: { module: 'uniforms', id: String(doc._id) }, createdBy: req.user._id,
    audienceRoles: ['SUPER_ADMIN', 'ACCOUNTANT'],
  }));
  const item = await UniformIssuance.findById(doc._id)
    .populate({ path: 'student', select: 'studentId firstName lastName class', populate: { path: 'class', select: 'name' } })
    .populate('academicYear', 'name')
    .populate('issuedBy approvedBy', 'fullName username role');
  res.json({ success: true, item, uniformPaid, availableForReceipt, totalAmount });
});

export const issueUploadSignature = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Uniform receipt not found');
  const doc = await UniformIssuance.findOne(branchFilter(req, { _id: req.params.id })).select('_id');
  if (!doc) throw new ApiError(404, 'Uniform receipt not found');
  const contentType = String(req.body.contentType || '').toLowerCase();
  const formats = { 'image/png': { format: 'png', resourceType: 'image' }, 'application/pdf': { format: 'pdf', resourceType: 'raw' } };
  const file = formats[contentType];
  if (!file) throw new ApiError(400, 'Only PNG and PDF receipts are supported');
  const { cloudName, apiKey, apiSecret, folder } = cloudinaryReceiptConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `uniform-${doc._id}-${timestamp}-${Math.random().toString(36).slice(2, 8)}`;
  const params = { folder, public_id: publicId, timestamp };
  res.json({
    success: true,
    upload: {
      cloudName, apiKey, folder, publicId, timestamp, resourceType: file.resourceType, format: file.format,
      signature: signCloudinaryUpload(params, apiSecret),
    },
  });
});

export const attachIssuanceFile = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Uniform receipt not found');
  const { cloudinaryPublicId, url, resourceType, format, originalName, bytes } = req.body;
  if (!['image', 'raw'].includes(resourceType) || !['png', 'pdf'].includes(format)) throw new ApiError(400, 'Unsupported uniform receipt attachment type');
  if ((format === 'png' && resourceType !== 'image') || (format === 'pdf' && resourceType !== 'raw')) throw new ApiError(400, 'Receipt attachment type does not match its format');
  if (!Number.isFinite(Number(bytes)) || Number(bytes) <= 0 || Number(bytes) > 8_000_000) throw new ApiError(400, 'Receipt attachment must be smaller than 8 MB');
  const { cloudName } = cloudinaryReceiptConfig();
  const expectedFilePrefix = `uniform-${req.params.id}-`;
  const escapedCloud = cloudName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const publicIdFile = String(cloudinaryPublicId || '').split('/').pop();
  if (!publicIdFile.startsWith(expectedFilePrefix) || !new RegExp(`^https://res\\.cloudinary\\.com/${escapedCloud}/(?:image|raw)/upload/`).test(String(url || ''))) {
    throw new ApiError(400, 'Cloudinary receipt attachment could not be verified');
  }
  const doc = await UniformIssuance.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Uniform receipt not found');
  if (doc.attachments.some((attachment) => attachment.cloudinaryPublicId === cloudinaryPublicId)) {
    return res.json({ success: true, item: doc });
  }
  doc.attachments.push({
    cloudinaryPublicId, url, resourceType, format,
    originalName: String(originalName || `uniform-receipt.${format}`).slice(0, 180),
    bytes: Number(bytes), uploadedBy: req.user._id,
  });
  await doc.save();
  await recordAudit(withBranch(req, {
    user: req.user, action: 'ATTACH_UNIFORM_RECEIPT', module: 'UNIFORMS', recordId: doc._id,
    recordLabel: doc.attachments.at(-1).originalName, newValue: { format, bytes: Number(bytes) },
  }));
  res.status(201).json({ success: true, item: doc });
});

export const updateIssuance = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Uniform issuance not found');
  const doc = await UniformIssuance.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Uniform issuance not found');

  const { items, notes, term } = req.body;
  if (!Array.isArray(items) || !items.length) throw new ApiError(400, 'At least one uniform item is required');

  const student = await Student.findOne(branchFilter(req, { _id: doc.student })).populate('academicYear', 'name terms');
  if (!student) throw new ApiError(404, 'Student not found');

  const termName = term || doc.term;
  if (!(student.academicYear?.terms || []).some((item) => item.name === termName)) {
    throw new ApiError(400, 'Term does not belong to the student academic year');
  }
  const paidAgg = await Payment.aggregate([
    { $match: branchFilter(req, { student: student._id, academicYear: doc.academicYear, term: termName, feeType: 'UNIFORM', status: 'ACTIVE' }) },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const uniformPaid = paidAgg[0]?.total || 0;
  const allOtherIssuances = await UniformIssuance.find(branchFilter(req, {
    _id: { $ne: doc._id }, student: student._id, academicYear: doc.academicYear,
    term: termName, status: { $in: ['ISSUED', 'PARTIALLY_RETURNED'] },
  })).select('items.amount');
  const allocatedElsewhere = allOtherIssuances.reduce((sum, receipt) => sum + receipt.items.reduce((lineSum, line) => lineSum + Number(line.amount || 0), 0), 0);
  const availableForReceipt = Math.max(0, uniformPaid - allocatedElsewhere);

  const lineItems = await normalizeReceiptItems(items, req);

  const totalAmount = lineItems.reduce((a, it) => a + it.amount, 0);
  if (doc.status !== 'DRAFT' && totalAmount !== availableForReceipt) throw new ApiError(400, `Receipt total must match the available uniform payment (${availableForReceipt.toLocaleString()} RWF)`);

  doc.items = lineItems;
  doc.notes = notes ?? doc.notes;
  doc.term = termName;
  await doc.save();

  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'UPDATE',
    module: 'UNIFORMS',
    recordId: doc._id,
    recordLabel: `Uniform issuance updated`,
    newValue: { items: doc.items, totalAmount },
    reason: req.body.reason || '',
  }));

  const populated = await UniformIssuance.findById(doc._id)
    .populate({ path: 'student', select: 'studentId firstName lastName class', populate: { path: 'class', select: 'name' } })
    .populate('academicYear', 'name')
    .populate('issuedBy approvedBy', 'fullName username');
  res.json({ success: true, item: populated, uniformPaid, totalAmount, availableForReceipt });
});
