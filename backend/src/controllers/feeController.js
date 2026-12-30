import mongoose from 'mongoose';
import FeeStructure, { FEE_TYPES } from '../models/FeeStructure.js';
import FeeItem from '../models/FeeItem.js';
import SchoolClass from '../models/SchoolClass.js';
import AcademicYear from '../models/AcademicYear.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { recordAudit, diffObjects } from '../services/auditService.js';
import { branchFilter, withBranch } from '../utils/branch.js';

export const listStructures = asyncHandler(async (req, res) => {
  const filter = branchFilter(req);
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.term) filter.term = req.query.term;
  if (req.query.class) filter.class = req.query.class;
  if (req.query.feeType) filter.feeType = req.query.feeType;
  if (req.query.status) filter.status = req.query.status;

  const items = await FeeStructure.find(filter)
    .populate('academicYear', 'name')
    .populate('class', 'name level')
    .sort({ term: 1, feeType: 1 });
  res.json({ success: true, items });
});

export const createStructure = asyncHandler(async (req, res) => {
  const { academicYear, term, feeType, requiredAmount, status } = req.body;
  const classIds = Array.isArray(req.body.classes) ? [...new Set(req.body.classes.map(String))] : (req.body.class ? [String(req.body.class)] : []);
  if (!academicYear || !term || !classIds.length || !feeType || requiredAmount === undefined) {
    throw new ApiError(400, 'Academic year, term, one or more classes, fee type and amount are required');
  }
  if (!FEE_TYPES.includes(feeType)) throw new ApiError(400, 'Invalid fee type');
  const amount = Number(requiredAmount);
  if (!Number.isFinite(amount) || amount < 0) throw new ApiError(400, 'Amount must be zero or more');

  if (!mongoose.isValidObjectId(academicYear) || classIds.some((id) => !mongoose.isValidObjectId(id))) throw new ApiError(400, 'Select a valid academic year and class');
  const [yearDoc, classCount] = await Promise.all([
    AcademicYear.findOne(branchFilter(req, { _id: academicYear })),
    SchoolClass.countDocuments(branchFilter(req, { _id: { $in: classIds } })),
  ]);
  if (!yearDoc || classCount !== classIds.length) throw new ApiError(400, 'Selected academic year and classes must belong to this branch');
  if (!(yearDoc.terms || []).some((t) => t.name === term)) throw new ApiError(400, 'Selected term does not belong to this academic year');

  const duplicates = await FeeStructure.find(branchFilter(req, { academicYear, term, class: { $in: classIds }, feeType })).select('class').lean();
  if (duplicates.length) {
    const names = await SchoolClass.find(branchFilter(req, { _id: { $in: duplicates.map((row) => row.class) } })).select('name').lean();
    throw new ApiError(409, `A ${feeType} fee already exists for: ${names.map((row) => row.name).join(', ')}`);
  }

  const docs = await FeeStructure.insertMany(classIds.map((classId) => withBranch(req, {
    academicYear, term, class: classId, feeType, requiredAmount: amount, status,
    activateAfterFirstPayment: feeType === 'TRIP' && req.body.activateAfterFirstPayment === true,
  })));
  await recordAudit(withBranch(req, {
    user: req.user, action: 'CREATE', module: 'FEES', recordId: docs[0]._id, recordLabel: feeType,
    newValue: { classes: classIds, term, requiredAmount: amount, activateAfterFirstPayment: docs[0].activateAfterFirstPayment },
  }));
  const populated = await Promise.all(docs.map((doc) => doc.populate([{ path: 'class', select: 'name' }, { path: 'academicYear', select: 'name' }])));
  res.status(201).json({ success: true, items: populated, item: populated[0] });
});

export const updateStructure = asyncHandler(async (req, res) => {
  const doc = await FeeStructure.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Fee structure not found');
  const before = doc.toObject();

  const { requiredAmount, status, term, activateAfterFirstPayment } = req.body;
  if (requiredAmount !== undefined) {
    const amount = Number(requiredAmount);
    if (!Number.isFinite(amount) || amount < 0) throw new ApiError(400, 'Amount must be zero or more');
    doc.requiredAmount = amount;
  }
  if (status) doc.status = status;
  if (activateAfterFirstPayment !== undefined) doc.activateAfterFirstPayment = doc.feeType === 'TRIP' && activateAfterFirstPayment === true;
  if (term) {
    const yearDoc = await AcademicYear.findOne(branchFilter(req, { _id: doc.academicYear }));
    if (!yearDoc || !(yearDoc.terms || []).some((t) => t.name === term)) {
      throw new ApiError(400, 'Selected term does not belong to this academic year');
    }
    doc.term = term;
  }

  await doc.save();
  const changes = diffObjects(before, doc.toObject(), ['requiredAmount', 'status', 'term', 'activateAfterFirstPayment']);
  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'UPDATE',
    module: 'FEES',
    recordId: doc._id,
    recordLabel: `${doc.feeType}`,
    oldValue: changes ? Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.from])) : null,
    newValue: changes,
    reason: req.body.reason || '',
  }));
  res.json({ success: true, item: await doc.populate([{ path: 'class', select: 'name' }, { path: 'academicYear', select: 'name' }]) });
});

export const archiveStructure = asyncHandler(async (req, res) => {
  const doc = await FeeStructure.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Fee structure not found');
  doc.status = 'INACTIVE';
  await doc.save();
  await recordAudit(withBranch(req, { user: req.user, action: 'ARCHIVE', module: 'FEES', recordId: doc._id, recordLabel: doc.feeType }));
  res.json({ success: true, item: doc });
});

export const listItems = asyncHandler(async (req, res) => {
  const filter = branchFilter(req);
  if (req.query.category) filter.category = req.query.category;
  if (req.query.status) filter.status = req.query.status;
  const items = await FeeItem.find(filter).populate('classes', 'name').sort({ category: 1, order: 1, createdAt: 1 });
  res.json({ success: true, items });
});

export const createItem = asyncHandler(async (req, res) => {
  const { category, name, price, classes, status, order } = req.body;
  if (!category || !name || price === undefined) throw new ApiError(400, 'Category, name and price are required');
  if (!['MATERIAL', 'UNIFORM'].includes(category)) throw new ApiError(400, 'Invalid category');
  if (!Number.isFinite(Number(price)) || Number(price) < 0) throw new ApiError(400, 'Price must be zero or more');

  const classIds = Array.isArray(classes) ? classes : [];
  if (classIds.some((id) => !mongoose.isValidObjectId(id))) throw new ApiError(400, 'Invalid class in fee item');
  if (classIds.length) {
    const count = await SchoolClass.countDocuments(branchFilter(req, { _id: { $in: classIds } }));
    if (count !== new Set(classIds.map(String)).size) throw new ApiError(400, 'All fee item classes must belong to this branch');
  }
  const doc = await FeeItem.create(withBranch(req, { category, name, price, classes: classIds, status, order: order || 0 }));
  await recordAudit(withBranch(req, { user: req.user, action: 'CREATE', module: 'FEE_ITEMS', recordId: doc._id, recordLabel: doc.name, newValue: doc.toObject() }));
  res.status(201).json({ success: true, item: await doc.populate('classes', 'name') });
});

export const updateItem = asyncHandler(async (req, res) => {
  const doc = await FeeItem.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Fee item not found');
  const before = doc.toObject();

  const { name, price, classes, status, order } = req.body;
  if (name) doc.name = name;
  if (price !== undefined) {
    if (!Number.isFinite(Number(price)) || Number(price) < 0) throw new ApiError(400, 'Price must be zero or more');
    doc.price = Number(price);
  }
  if (classes !== undefined) {
    if (!Array.isArray(classes) || classes.some((id) => !mongoose.isValidObjectId(id))) {
      throw new ApiError(400, 'Fee item classes must be a list of valid class identifiers');
    }
    if (classes.length) {
      const count = await SchoolClass.countDocuments(branchFilter(req, { _id: { $in: classes } }));
      if (count !== new Set(classes.map(String)).size) throw new ApiError(400, 'All fee item classes must belong to this branch');
    }
    doc.classes = [...new Set(classes.map(String))];
  }
  if (status) doc.status = status;
  if (order !== undefined) doc.order = order;

  await doc.save();
  const changes = diffObjects(before, doc.toObject(), ['name', 'price', 'classes', 'status', 'order']);
  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'UPDATE',
    module: 'FEE_ITEMS',
    recordId: doc._id,
    recordLabel: doc.name,
    oldValue: changes ? Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.from])) : null,
    newValue: changes,
    reason: req.body.reason || '',
  }));
  res.json({ success: true, item: await doc.populate('classes', 'name') });
});

export const archiveItem = asyncHandler(async (req, res) => {
  const doc = await FeeItem.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Fee item not found');
  doc.status = 'INACTIVE';
  await doc.save();
  await recordAudit(withBranch(req, { user: req.user, action: 'ARCHIVE', module: 'FEE_ITEMS', recordId: doc._id, recordLabel: doc.name }));
  res.json({ success: true, item: doc });
});

// Validates that configured MATERIAL / UNIFORM component totals match the class fee structure.
export const validateTotals = asyncHandler(async (req, res) => {
  const classes = await SchoolClass.find(branchFilter(req, { status: 'ACTIVE' })).sort({ order: 1 });
  const structures = await FeeStructure.find(branchFilter(req, { status: 'ACTIVE', feeType: { $in: ['MATERIALS', 'UNIFORM'] } })).populate('class', 'name');
  const items = await FeeItem.find(branchFilter(req, { status: 'ACTIVE' }));

  const results = [];
  for (const cls of classes) {
    for (const [category, feeType] of [['MATERIAL', 'MATERIALS'], ['UNIFORM', 'UNIFORM']]) {
      const applicable = items.filter(
        (i) => i.category === category && (!i.classes.length || i.classes.some((c) => String(c) === String(cls._id)))
      );
      const componentTotal = applicable.reduce((a, i) => a + i.price, 0);
      const structure = structures.find((s) => String(s.class?._id || s.class) === String(cls._id) && s.feeType === feeType);
      const required = structure?.requiredAmount || 0;
      results.push({
        class: cls.name,
        category,
        feeType,
        componentTotal,
        required,
        matches: componentTotal === required,
        componentCount: applicable.length,
      });
    }
  }

  const mismatches = results.filter((r) => !r.matches && r.componentCount > 0);
  res.json({ success: true, items: results, mismatches });
});
