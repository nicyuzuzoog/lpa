import mongoose from 'mongoose';
import FeeStructure from '../models/FeeStructure.js';
import Payment from '../models/Payment.js';
import PaymentReversal from '../models/PaymentReversal.js';
import Student from '../models/Student.js';
import Setting from '../models/Setting.js';
import UniformEntitlement from '../models/UniformEntitlement.js';
import UniformItem from '../models/UniformItem.js';
import TransportEnrollment from '../models/TransportEnrollment.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { parsePagination, nextSequence, pad } from '../utils/sequence.js';
import { recordAudit, diffObjects } from '../services/auditService.js';
import { notify } from '../services/notificationService.js';
import { allocatedPaidFor, batchFeeSummaries, feeOverrideFor, getStudentFeeSummary, mealsRequiredFor, paymentStatusFor, refreshUniformEntitlements } from '../services/feeService.js';
import { branchFilter, withBranch } from '../utils/branch.js';
import { escapeRegex } from '../utils/regex.js';

const ALLOWED_FEE_TYPES = ['SCHOOL_FEES', 'MATERIALS', 'UNIFORM', 'MEALS', 'TRIP', 'TRANSPORT', 'OTHER'];

function normalizeDay(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, 'Invalid date');
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

async function requiredFor(student, feeType, term = student.term) {
  // Class/term MEALS structures override the general school meal setting.
  if (feeType === 'MEALS') return mealsRequiredFor(student, term);
  if (feeType === 'SCHOOL_FEES') {
    const summary = await getStudentFeeSummary(student, { feeType, term });
    return summary.rows.find((row) => row.feeType === feeType)?.required || 0;
  }
  const structure = await FeeStructure.findOne({
    class: student.class,
    academicYear: student.academicYear,
    term,
    feeType,
    status: 'ACTIVE',
  });
  if (!structure) return 0;
  // Per-student discount: the child's override replaces the class amount.
  return feeOverrideFor(student, feeType) ?? structure.requiredAmount;
}

async function paidFor(student, feeType, excludePaymentId = null, term = student.term) {
  const academicYearId = student.academicYear?._id || student.academicYear;
  const match = {
    student: student._id,
    academicYear: academicYearId,
    term,
    feeType,
    status: 'ACTIVE',
  };
  if (excludePaymentId) match._id = { $ne: excludePaymentId };
  const agg = await Payment.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
  return agg[0]?.total || 0;
}

// How much of the student's money is already allocated to this fee type
// (meals-first waterfall; uniform keeps its own per-type tracking).
async function settledPaidFor(student, feeType, opts = {}) {
  if (feeType === 'UNIFORM' || feeType === 'TRIP') {
    const own = await paidFor(student, feeType, opts.excludePaymentId, opts.term || student.term);
    return own + Number(opts.extraAmount || 0);
  }
  return allocatedPaidFor(student, feeType, opts);
}

async function nextReceiptNumber(date = new Date(), branch = null) {
  const prefix = (await Setting.get('receipt_prefix', 'RCT', branch)) || 'RCT';
  const seq = await nextSequence('receipt');
  const y = date.getFullYear();
  return `${prefix}-${y}-${pad(seq, 6)}`;
}

export const listPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = branchFilter(req);

  if (req.query.receiptNumber) filter.receiptNumber = new RegExp(escapeRegex(String(req.query.receiptNumber).trim()), 'i');
  if (req.query.student) filter.student = req.query.student;
  if (req.query.feeType) filter.feeType = req.query.feeType;
  if (req.query.paymentMethod) filter.paymentMethod = req.query.paymentMethod;
  if (req.query.status) filter.status = req.query.status;
  else filter.status = { $ne: 'VOID' };
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.term) filter.term = req.query.term;
  if (req.query.dateFrom || req.query.dateTo) {
    filter.paymentDate = {};
    if (req.query.dateFrom) {
      const from = new Date(req.query.dateFrom);
      if (Number.isNaN(from.getTime())) throw new ApiError(400, 'Invalid start date');
      filter.paymentDate.$gte = from;
    }
    if (req.query.dateTo) {
      const to = new Date(req.query.dateTo);
      if (Number.isNaN(to.getTime())) throw new ApiError(400, 'Invalid end date');
      to.setHours(23, 59, 59, 999);
      filter.paymentDate.$lte = to;
    }
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
    filter.$or = [{ receiptNumber: rx }];
  }

  if (req.query.class) {
    const students = await Student.find(branchFilter(req, { class: req.query.class })).select('_id');
    filter.student = { $in: [...students.map((s) => s._id), ...(filter.student ? [filter.student] : [])] };
  }

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate({ path: 'student', select: 'studentId firstName lastName class' })
      .populate('academicYear', 'name')
      .populate('recordedBy', 'fullName username role')
      .sort({ paymentDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Payment.countDocuments(filter),
  ]);

  const sumAgg = await Payment.aggregate([
    { $match: filter },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);

  res.json({
    success: true,
    items,
    total,
    page,
    pages: Math.ceil(total / limit),
    totalAmount: sumAgg[0]?.total || 0,
  });
});

export const createPayment = asyncHandler(async (req, res) => {
  const { student: studentRef, paymentMethod, paymentDate, receivedDate, note, payerName, dueDate } = req.body;

  // A single submission may cover several fee types at once (e.g. materials and
  // school fees together). Callers send `items: [{ feeType, amount }]`; the old
  // single `feeType`/`amount` pair is still accepted for backward compatibility.
  const rawItems = Array.isArray(req.body.items) && req.body.items.length
    ? req.body.items
    : [{ feeType: req.body.feeType, amount: req.body.amount }];
  const items = rawItems.map((it) => ({
    feeType: it?.feeType,
    amount: Number(it?.amount),
    transportEnrollment: it?.transportEnrollment,
    transportPeriod: it?.transportPeriod,
  }));

  if (!studentRef) throw new ApiError(400, 'Student is required');
  const normalizedMethod = String(paymentMethod || '').trim().toUpperCase().replace(/[.\s-]+/g, '_');
  const allowedMethods = ['CASH', 'BANK_OF_KIGALI', 'EQUITY_BANK', 'URUBUTO_PAY', 'MOMO_PASTER', 'MOMO_M_PASTER', 'BANK', 'OTHER'];
  if (!allowedMethods.includes(normalizedMethod)) throw new ApiError(400, 'Select a valid payment method');
  // The depositor ("Paid by") is captured on every payment so the receipt and
  // the payments list always show who actually paid.
  if (!String(payerName || '').trim()) {
    throw new ApiError(400, 'Enter the name of the person who paid');
  }
  for (const it of items) {
    if (!ALLOWED_FEE_TYPES.includes(it.feeType)) throw new ApiError(400, 'Select a valid fee type for every payment line');
    if (!Number.isFinite(it.amount)) throw new ApiError(400, 'Payment amount is required');
    if (it.amount <= 0) throw new ApiError(400, 'Payment amount cannot be zero or negative');
    if (!Number.isInteger(it.amount)) throw new ApiError(400, 'Payment amount must be a whole number');
  }

  const student = await Student.findOne(branchFilter(req, { _id: studentRef })).populate('class', 'name').populate('academicYear', 'name terms');
  if (!student) throw new ApiError(404, 'This student does not exist');
  if (!student.academicYear) throw new ApiError(400, 'This student has no valid academic year');

  if (req.body.academicYear && String(req.body.academicYear) !== String(student.academicYear._id)) {
    throw new ApiError(400, 'Payment academic year must match the student academic year');
  }
  const term = req.body.term || student.term;
  if (!term) throw new ApiError(400, 'Term is required');
  const yearDoc = student.academicYear;
  const yearTerms = (yearDoc.terms || []).map((t) => t.name);
  // If academic year was populated as doc, it may not have terms; fetch if needed
  let validTerms = yearTerms;
  if (!validTerms.length) {
    const y = await (await import('../models/AcademicYear.js')).default.findById(student.academicYear._id || student.academicYear).select('terms').lean();
    validTerms = (y?.terms || []).map((t) => t.name);
  }
  if (validTerms.length && !validTerms.includes(term)) throw new ApiError(400, 'Payment term must belong to the student academic year');

  if (req.body.receiptNumber) {
    const dup = await Payment.findOne({ receiptNumber: String(req.body.receiptNumber).toUpperCase().trim() });
    if (dup) throw new ApiError(409, 'This receipt number already exists');
  }

  // Current outstanding per fee type, from the same meals-first waterfall used
  // everywhere else in the app.
  const before = await getStudentFeeSummary(student, { term });
  const balanceByType = {};
  for (const row of before.rows) {
    balanceByType[row.feeType] = row.activationAfterFirstPayment && row.paid <= 0
      ? row.chargeAmount
      : row.balance;
  }
  for (const item of items) {
    if (item.feeType === 'UNIFORM') continue;
    const feeRow = before.rows.find((row) => row.feeType === item.feeType);
    const canActivate = feeRow?.activationAfterFirstPayment && feeRow.paid <= 0 && feeRow.chargeAmount > 0;
    if (!feeRow || (feeRow.balance <= 0 && !canActivate)) {
      throw new ApiError(400, `${item.feeType} is not payable for this student in ${term}`);
    }
    if (item.feeType === 'TRANSPORT') {
      const enrollment = await TransportEnrollment.findOne(branchFilter(req, {
        _id: item.transportEnrollment,
        student: student._id,
        academicYear: student.academicYear._id,
        status: 'ACTIVE',
      }));
      if (!enrollment || String(item.transportEnrollment) !== String(feeRow.transportEnrollment) || item.transportPeriod !== feeRow.period) {
        throw new ApiError(400, 'This student has no active transport enrollment for the selected period');
      }
    }
  }

  // Collapse repeated fee types (e.g. two materials lines) into one amount.
  const requested = new Map();
  const order = [];
  for (const it of items) {
    if (!requested.has(it.feeType)) {
      requested.set(it.feeType, 0);
      order.push(it.feeType);
    }
    requested.set(it.feeType, requested.get(it.feeType) + it.amount);
  }

  // Split the money into the fee it is meant for and any overflow. Overflow
  // from a core fee (materials/other) falls through to school fees, mirroring
  // the balance waterfall, so extra money is never lost. Meals is a fixed
  // charge and may never be overpaid; uniform keeps its own overpayment.
  const allocations = new Map();
  let schoolFeesExtra = 0;
  for (const feeType of order) {
    const amount = requested.get(feeType);
    if (feeType === 'UNIFORM') {
      allocations.set(feeType, amount);
      continue;
    }
    const balance = balanceByType[feeType] ?? 0;
    if (feeType === 'MEALS' || feeType === 'TRIP' || feeType === 'TRANSPORT') {
      if (amount > balance) {
        throw new ApiError(
          400,
          feeType === 'MEALS'
            ? (balance > 0
              ? `A meal payment cannot exceed the outstanding meal balance of ${balance.toLocaleString('en-US')} RWF`
              : 'This student has no outstanding meal balance to pay')
            : feeType === 'TRANSPORT'
              ? `Transport payment cannot exceed the outstanding transport balance of ${balance.toLocaleString('en-US')} RWF`
              : (balance > 0
              ? `A trip payment cannot exceed the outstanding trip balance of ${balance.toLocaleString('en-US')} RWF`
              : 'This student has no outstanding trip balance to pay')
        );
      }
      allocations.set(feeType, amount);
      continue;
    }
    const applied = Math.max(0, Math.min(amount, balance));
    if (applied > 0) allocations.set(feeType, (allocations.get(feeType) || 0) + applied);
    if (amount - applied > 0) schoolFeesExtra += amount - applied;
  }
  if (schoolFeesExtra > 0) {
    allocations.set('SCHOOL_FEES', (allocations.get('SCHOOL_FEES') || 0) + schoolFeesExtra);
  }

  if (!allocations.size) throw new ApiError(400, 'Nothing to record: the selected fees are already fully paid');

  const payDate = paymentDate ? new Date(paymentDate) : new Date();
  if (Number.isNaN(payDate.getTime())) throw new ApiError(400, 'Payment date is invalid');
  const recDate = receivedDate ? new Date(receivedDate) : null;
  if (!recDate || Number.isNaN(recDate.getTime())) throw new ApiError(400, 'Received/acknowledged date is required');
  if (normalizeDay(recDate).getTime() < normalizeDay(payDate).getTime()) {
    throw new ApiError(400, 'Received/acknowledged date cannot be before the payment date');
  }
  let due = null;
  if (dueDate) due = normalizeDay(dueDate);

  const nonUniformRecorded = [...allocations.entries()]
    .filter(([t]) => t !== 'UNIFORM')
    .reduce((a, [, v]) => a + v, 0);
  const tripRow = before.rows.find((row) => row.feeType === 'TRIP');
  const activatesTrip = Boolean(
    allocations.get('TRIP') > 0 && tripRow?.activationAfterFirstPayment && tripRow.paid <= 0
  );
  const projectedBalance = before.totalBalance + (activatesTrip ? tripRow.chargeAmount : 0) - nonUniformRecorded;
  if (nonUniformRecorded > 0 && projectedBalance > 0 && !due) {
    throw new ApiError(400, 'Enter the date the student will come back to pay the remaining balance');
  }
  if (due && normalizeDay(payDate).getTime() > due.getTime()) {
    throw new ApiError(400, 'The come-back-to-pay date cannot be before the payment date');
  }

  const entries = [...allocations.entries()];
  const created = [];
  for (let i = 0; i < entries.length; i += 1) {
    const [feeType, amount] = entries[i];
    const receipt = i === 0 && req.body.receiptNumber
      ? String(req.body.receiptNumber).toUpperCase().trim()
      : await nextReceiptNumber(payDate, req.branchId);
    const doc = await Payment.create(withBranch(req, {
      receiptNumber: receipt,
      student: student._id,
      academicYear: student.academicYear._id,
      term,
      feeType,
      ...(feeType === 'TRANSPORT' ? {
        transportEnrollment: items.find((item) => item.feeType === 'TRANSPORT')?.transportEnrollment,
        transportPeriod: items.find((item) => item.feeType === 'TRANSPORT')?.transportPeriod,
      } : {}),
      amount,
      paymentMethod: normalizedMethod,
      payerName: String(payerName || '').trim(),
      paymentDate: payDate,
      receivedDate: recDate,
      dueDate: due,
      recordedBy: req.user._id,
      balanceBefore: balanceByType[feeType] ?? 0,
      balanceAfter: (balanceByType[feeType] ?? 0) - amount,
      note: [feeType === 'TRANSPORT' ? `Transport ${items.find((item) => item.feeType === 'TRANSPORT')?.transportPeriod || ''}` : '', note].filter(Boolean).join(' - '),
    }));
    created.push(doc);
  }

  // Refresh the stored "balance after" now that every line is in the books.
  const after = await getStudentFeeSummary(student, { term });
  const afterByType = {};
  for (const row of after.rows) afterByType[row.feeType] = row.balance;
  for (const doc of created) {
    doc.balanceAfter = afterByType[doc.feeType] ?? doc.balanceAfter;
    await doc.save();
  }

  const uniformDoc = created.find((d) => d.feeType === 'UNIFORM');
  if (uniformDoc) {
    await refreshUniformEntitlements({ student, academicYear: student.academicYear._id, term, payment: uniformDoc });
  }

  for (const doc of created) {
    await recordAudit(withBranch(req, {
      user: req.user,
      action: 'CREATE_PAYMENT',
      module: 'PAYMENTS',
      recordId: doc._id,
      recordLabel: doc.receiptNumber,
      newValue: {
        student: `${student.studentId} - ${student.firstName} ${student.lastName}`,
        feeType: doc.feeType,
        amount: doc.amount,
        paymentMethod: normalizedMethod,
        balanceAfter: doc.balanceAfter,
      },
    }));
  }

  const total = created.reduce((a, d) => a + d.amount, 0);
  const lineSummary = created.map((d) => `${d.feeType}: ${d.amount.toLocaleString()}`).join(', ');
  await notify(withBranch(req, {
    title: created.length > 1 ? 'Payments recorded' : 'Payment recorded',
    message: `${created[0].receiptNumber}: ${total.toLocaleString()} RWF received from ${student.firstName} ${student.lastName} (${lineSummary})`,
    type: 'PAYMENT',
    relatedRecord: { module: 'payments', id: String(created[0]._id) },
    createdBy: req.user._id,
  }));

  const populated = await Payment.find({ _id: { $in: created.map((d) => d._id) } })
    .populate({ path: 'student', select: 'studentId firstName lastName class' })
    .populate('academicYear', 'name')
    .populate('recordedBy', 'fullName username role');

  res.status(201).json({ success: true, items: populated, item: populated[0] });
});

export const getPayment = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Payment not found');
  const doc = await Payment.findOne(branchFilter(req, { _id: req.params.id }))
    .populate({ path: 'student', select: 'studentId firstName lastName class gender motherPhone fatherPhone' })
    .populate('academicYear', 'name')
    .populate('recordedBy', 'fullName username role');
  if (!doc) throw new ApiError(404, 'Payment not found');
  const corrections = await PaymentReversal.find({ payment: doc._id }).populate('changedBy', 'fullName username role');
  res.json({ success: true, item: doc, corrections });
});

export const getReceipt = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Payment not found');
  const doc = await Payment.findOne(branchFilter(req, { _id: req.params.id }))
    .populate({ path: 'student', select: 'studentId firstName lastName class gender' })
    .populate('academicYear', 'name')
    .populate('recordedBy', 'fullName username role');
  if (!doc) throw new ApiError(404, 'Payment not found');

  const student = await Student.findById(doc.student._id).populate('class', 'name').populate('academicYear', 'name terms');
  if (!student) throw new ApiError(404, 'Student not found');
  const summary = await getStudentFeeSummary(student, { feeType: doc.feeType, term: doc.term });

  const settings = {
    schoolName: (await Setting.get('school_name', 'Light Peace Academy', req.branchId)) || 'Light Peace Academy',
    schoolLogo: (await Setting.get('school_logo', '', req.branchId)) || '',
    schoolAddress: (await Setting.get('school_address', '', req.branchId)) || '',
    schoolPhone: (await Setting.get('school_phone', '', req.branchId)) || '',
    schoolEmail: (await Setting.get('school_email', '', req.branchId)) || '',
  };

  res.json({
    success: true,
    receipt: { ...doc.toObject(), student, academicYear: doc.academicYear },
    feeRow: summary.rows.find((r) => r.feeType === doc.feeType) || null,
    settings,
  });
});

export const updatePayment = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Payment not found');
  const doc = await Payment.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Payment not found');
  if (doc.status !== 'ACTIVE') throw new ApiError(400, `This payment has already been ${doc.status.toLowerCase()}`);
  const reason = req.body.reason;
  if (!reason || !String(reason).trim()) throw new ApiError(400, 'A reason is required to edit a payment');

  const before = doc.toObject();
  const allowed = ['amount', 'paymentMethod', 'paymentDate', 'receivedDate', 'feeType', 'note', 'payerName', 'dueDate'];
  for (const key of allowed) if (req.body[key] !== undefined && req.body[key] !== '') doc[key] = req.body[key];
  const normalizedMethod = String(doc.paymentMethod || '').trim().toUpperCase().replace(/[.\s-]+/g, '_');
  const allowedMethods = ['CASH', 'BANK_OF_KIGALI', 'EQUITY_BANK', 'URUBUTO_PAY', 'MOMO_PASTER', 'MOMO_M_PASTER', 'BANK', 'OTHER'];
  const keepLegacyMobileMoney = before.paymentMethod === 'MOBILE_MONEY' && normalizedMethod === 'MOBILE_MONEY';
  if (!allowedMethods.includes(normalizedMethod) && !keepLegacyMobileMoney) throw new ApiError(400, 'Select a valid payment method');
  if (req.body.feeType !== undefined && !ALLOWED_FEE_TYPES.includes(req.body.feeType)) throw new ApiError(400, 'Select a valid fee type');
  doc.paymentMethod = normalizedMethod;
  if (!Number.isFinite(Number(doc.amount)) || Number(doc.amount) <= 0) throw new ApiError(400, 'Payment amount must be greater than zero');
  if (!Number.isInteger(Number(doc.amount))) throw new ApiError(400, 'Payment amount must be a whole number');
  if (!String(doc.payerName || '').trim()) {
    throw new ApiError(400, 'Enter the name of the person who paid');
  }

  const changes = diffObjects(before, doc.toObject(), allowed);
  if (!changes) throw new ApiError(400, 'No changes detected');

  const student = await Student.findById(doc.student);
  if (!student) throw new ApiError(404, 'Student not found');
  let required = ['UNIFORM', 'TRANSPORT'].includes(doc.feeType) ? 0 : await requiredFor(student, doc.feeType, doc.term);
  let otherPaid = ['UNIFORM', 'TRANSPORT'].includes(doc.feeType) ? 0 : await settledPaidFor(student, doc.feeType, { excludePaymentId: doc._id, term: doc.term });
  if (doc.feeType === 'TRANSPORT') {
    const enrollment = await TransportEnrollment.findOne(branchFilter(req, { _id: doc.transportEnrollment }));
    if (!enrollment) throw new ApiError(400, 'Transport enrollment for this payment was not found');
    required = enrollment.amountPerPeriod;
    const aggregate = await Payment.aggregate([
      { $match: branchFilter(req, { _id: { $ne: doc._id }, transportEnrollment: enrollment._id, transportPeriod: doc.transportPeriod, feeType: 'TRANSPORT', status: 'ACTIVE' }) },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    otherPaid = aggregate[0]?.total || 0;
  }
  doc.balanceBefore = required - otherPaid;

  if ((doc.feeType === 'MEALS' || doc.feeType === 'TRIP' || doc.feeType === 'TRANSPORT') && Number(doc.amount) > doc.balanceBefore) {
    throw new ApiError(
      400,
      doc.feeType === 'MEALS'
        ? (doc.balanceBefore > 0
          ? `A meal payment cannot exceed the outstanding meal balance of ${doc.balanceBefore.toLocaleString('en-US')} RWF`
          : 'This student has no outstanding meal balance to pay')
        : doc.feeType === 'TRANSPORT'
          ? `Transport payment cannot exceed the remaining ${doc.balanceBefore.toLocaleString('en-US')} RWF`
          : (doc.balanceBefore > 0
          ? `A trip payment cannot exceed the outstanding trip balance of ${doc.balanceBefore.toLocaleString('en-US')} RWF`
          : 'This student has no outstanding trip balance to pay')
    );
  }

  doc.balanceAfter = doc.feeType === 'UNIFORM'
    ? 0
    : doc.feeType === 'TRANSPORT'
      ? doc.balanceBefore - Number(doc.amount)
      : required - (await settledPaidFor(student, doc.feeType, { excludePaymentId: doc._id, extraAmount: Number(doc.amount), term: doc.term }));

  if (doc.balanceAfter > 0 && !doc.dueDate) {
    throw new ApiError(400, 'Enter the date the student will come back to pay the remaining balance');
  }
  if (doc.dueDate && normalizeDay(doc.paymentDate).getTime() > normalizeDay(doc.dueDate).getTime()) {
    throw new ApiError(400, 'The come-back-to-pay date cannot be before the payment date');
  }
  if (doc.receivedDate) {
    const recDate = new Date(doc.receivedDate);
    if (Number.isNaN(recDate.getTime())) throw new ApiError(400, 'Received/acknowledged date is invalid');
    if (normalizeDay(recDate).getTime() < normalizeDay(new Date(doc.paymentDate)).getTime()) {
      throw new ApiError(400, 'Received/acknowledged date cannot be before the payment date');
    }
    doc.receivedDate = recDate;
  }

  await doc.save();

  await PaymentReversal.create(withBranch(req, {
    payment: doc._id,
    type: 'CORRECTION',
    originalAmount: before.amount,
    correctedAmount: doc.amount,
    reason: String(reason).trim(),
    changedBy: req.user._id,
  }));

  if (before.feeType === 'UNIFORM' || doc.feeType === 'UNIFORM') {
    await UniformEntitlement.deleteMany({ payment: doc._id });
    await refreshUniformEntitlements({ student, academicYear: doc.academicYear, term: doc.term, payment: doc.feeType === 'UNIFORM' ? doc : null });
  }

  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'CORRECT_PAYMENT',
    module: 'PAYMENTS',
    recordId: doc._id,
    recordLabel: doc.receiptNumber,
    oldValue: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.from])),
    newValue: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.to])),
    reason: String(reason).trim(),
  }));

  await notify(withBranch(req, {
    title: 'Payment corrected',
    message: `${doc.receiptNumber} was corrected by ${req.user.fullName}. Reason: ${reason}`,
    type: 'PAYMENT',
    relatedRecord: { module: 'payments', id: String(doc._id) },
    createdBy: req.user._id,
  }));

  res.json({ success: true, item: await doc.populate([{ path: 'student', select: 'studentId firstName lastName' }, { path: 'recordedBy', select: 'fullName username' }]) });
});

async function settlePayment(req, res, status, type) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Payment not found');
  const doc = await Payment.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Payment not found');
  if (doc.status !== 'ACTIVE') throw new ApiError(400, `This payment has already been ${doc.status.toLowerCase()}`);
  const reason = req.body.reason;
  if (!reason || !String(reason).trim()) throw new ApiError(400, `A reason is required to ${type.toLowerCase()} a payment`);

  doc.status = status;
  await doc.save();

  await PaymentReversal.create(withBranch(req, {
    payment: doc._id,
    type,
    originalAmount: doc.amount,
    reason: String(reason).trim(),
    changedBy: req.user._id,
  }));

  const student = await Student.findById(doc.student);

  if (doc.feeType === 'UNIFORM' && student) {
    await UniformEntitlement.deleteMany({ payment: doc._id });
    await refreshUniformEntitlements({ student, academicYear: doc.academicYear, term: doc.term });
  }

  await recordAudit(withBranch(req, {
    user: req.user,
    action: `${type}_PAYMENT`,
    module: 'PAYMENTS',
    recordId: doc._id,
    recordLabel: doc.receiptNumber,
    oldValue: { status: 'ACTIVE', amount: doc.amount },
    newValue: { status },
    reason: String(reason).trim(),
  }));

  await notify(withBranch(req, {
    title: `Payment ${type.toLowerCase()}ed`,
    message: `${doc.receiptNumber} (${doc.amount.toLocaleString()} RWF) was ${type.toLowerCase()}ed by ${req.user.fullName}`,
    type: 'PAYMENT',
    relatedRecord: { module: 'payments', id: String(doc._id) },
    createdBy: req.user._id,
  }));

  res.json({ success: true, item: doc });
}

export const reversePayment = asyncHandler(async (req, res) => settlePayment(req, res, 'REVERSED', 'REVERSAL'));
export const voidPayment = asyncHandler(async (req, res) => settlePayment(req, res, 'VOID', 'VOID'));

export const studentBalances = asyncHandler(async (req, res) => {
  const filter = branchFilter(req, { status: 'ACTIVE' });
  if (req.query.class) filter.class = req.query.class;
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.term) filter.term = req.query.term;
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
    filter.$or = [{ firstName: rx }, { lastName: rx }, { studentId: rx }];
  }

  const students = await Student.find(filter)
    .populate('class', 'name')
    .populate('academicYear', 'name')
    .sort({ firstName: 1, lastName: 1 })
    .limit(1000);

  const summaries = await batchFeeSummaries(students);

  let rows = students.map((s) => {
    const summary = summaries.get(String(s._id));
    return {
      student: s,
      name: s.fullName || `${s.firstName} ${s.lastName}`.trim(),
      studentId: s.studentId,
      class: s.class?.name || '',
      academicYear: s.academicYear?.name || '',
      term: s.term || '',
      required: summary.totalRequired,
      paid: summary.totalPaid,
      balance: summary.totalBalance,
      status: summary.overallStatus,
      breakdown: summary.rows,
    };
  });

  if (req.query.status) {
    const wanted = String(req.query.status).trim().toUpperCase();
    rows = rows.filter((r) => r.status === wanted);
  }

  const totals = rows.reduce(
    (acc, r) => ({ required: acc.required + r.required, paid: acc.paid + r.paid, balance: acc.balance + r.balance }),
    { required: 0, paid: 0, balance: 0 }
  );

  res.json({ success: true, items: rows, totals });
});

export { paymentStatusFor };
