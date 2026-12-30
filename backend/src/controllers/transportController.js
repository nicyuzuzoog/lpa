import mongoose from 'mongoose';
import AcademicYear from '../models/AcademicYear.js';
import Payment from '../models/Payment.js';
import Student from '../models/Student.js';
import TransportEnrollment from '../models/TransportEnrollment.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { recordAudit } from '../services/auditService.js';
import { branchFilter, withBranch } from '../utils/branch.js';
import Setting from '../models/Setting.js';
import { nextSequence, pad } from '../utils/sequence.js';

const METHODS = ['CASH', 'BANK_OF_KIGALI', 'EQUITY_BANK', 'URUBUTO_PAY', 'MOMO_PASTER', 'MOMO_M_PASTER', 'OTHER'];
const currentMonth = () => new Date().toISOString().slice(0, 7);

function validMonth(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ''));
}

function normalizeDay(input) {
  const date = input ? new Date(input) : new Date();
  if (Number.isNaN(date.getTime())) throw new ApiError(400, 'Payment date is invalid');
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function monthIsDue(start, selected) {
  return validMonth(start) && validMonth(selected) && selected >= start && selected <= currentMonth();
}

function termIsDue(year, start, selected) {
  const terms = year?.terms || [];
  const startIndex = terms.findIndex((term) => term.name === start);
  const selectedIndex = terms.findIndex((term) => term.name === selected);
  const activeIndex = terms.findIndex((term) => term.status === 'ACTIVE');
  return startIndex >= 0 && selectedIndex >= startIndex && activeIndex >= selectedIndex;
}

function periodFor(enrollment, month, term) {
  return enrollment.frequency === 'MONTHLY' ? month : term;
}

export const listTransportEnrollments = asyncHandler(async (req, res) => {
  const month = validMonth(req.query.month) ? req.query.month : currentMonth();
  const yearFilter = {};
  if (req.query.academicYear) yearFilter.academicYear = req.query.academicYear;
  if (req.query.status) yearFilter.status = req.query.status;
  const enrollments = await TransportEnrollment.find(branchFilter(req, yearFilter))
    .populate({ path: 'student', select: 'studentId firstName lastName class status', populate: { path: 'class', select: 'name' } })
    .populate('academicYear', 'name terms')
    .populate('createdBy', 'fullName username')
    .sort({ status: 1, route: 1, createdAt: -1 });

  const periods = enrollments.map((item) => periodFor(item, month, req.query.term || ''));
  const payments = enrollments.length
    ? await Payment.aggregate([
        { $match: branchFilter(req, { feeType: 'TRANSPORT', status: 'ACTIVE', transportEnrollment: { $in: enrollments.map((item) => item._id) }, transportPeriod: { $in: [...new Set(periods.filter(Boolean))] } }) },
        { $group: { _id: { enrollment: '$transportEnrollment', period: '$transportPeriod' }, total: { $sum: '$amount' } } },
      ])
    : [];
  const paidByKey = new Map(payments.map((payment) => [`${payment._id.enrollment}|${payment._id.period}`, payment.total]));

  const items = enrollments.map((enrollment) => {
    const period = periodFor(enrollment, month, req.query.term || '');
    const due = enrollment.status === 'ACTIVE' && (enrollment.frequency === 'MONTHLY'
      ? monthIsDue(enrollment.startPeriod, period)
      : termIsDue(enrollment.academicYear, enrollment.startPeriod, period));
    const paid = due ? (paidByKey.get(`${enrollment._id}|${period}`) || 0) : 0;
    const expected = due ? enrollment.amountPerPeriod : 0;
    return { ...enrollment.toObject(), period, due, expected, paid, balance: Math.max(0, expected - paid) };
  });
  const active = items.filter((item) => item.status === 'ACTIVE');
  res.json({
    success: true,
    items,
    totals: {
      enrolled: active.length,
      expected: active.reduce((sum, item) => sum + item.expected, 0),
      paid: active.reduce((sum, item) => sum + item.paid, 0),
      balance: active.reduce((sum, item) => sum + item.balance, 0),
    },
  });
});

export const createTransportEnrollment = asyncHandler(async (req, res) => {
  const { student: studentId, route, frequency, amountPerPeriod } = req.body;
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Select a valid student');
  if (!String(route || '').trim()) throw new ApiError(400, 'Enter the transport route or destination');
  if (!['MONTHLY', 'TERM'].includes(frequency)) throw new ApiError(400, 'Select monthly or termly payment');
  const amount = Number(amountPerPeriod);
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError(400, 'Enter a whole-number transport price greater than zero');

  const student = await Student.findOne(branchFilter(req, { _id: studentId, status: 'ACTIVE' })).populate('academicYear', 'name terms');
  if (!student) throw new ApiError(404, 'Active student not found');
  if (!student.academicYear) throw new ApiError(400, 'Student has no academic year');
  const year = student.academicYear;
  const activeTerm = year.terms?.find((item) => item.status === 'ACTIVE')?.name || year.terms?.[0]?.name || '';
  const startPeriod = String(req.body.startPeriod || (frequency === 'MONTHLY' ? currentMonth() : activeTerm)).trim();
  if (frequency === 'MONTHLY' && !validMonth(startPeriod)) throw new ApiError(400, 'Select a valid starting month');
  if (frequency === 'TERM' && !year.terms?.some((item) => item.name === startPeriod)) throw new ApiError(400, 'Select a term from the student academic year');

  const duplicate = await TransportEnrollment.findOne(branchFilter(req, { student: student._id, academicYear: year._id, status: 'ACTIVE' }));
  if (duplicate) throw new ApiError(409, 'This student is already enrolled in transport for this academic year');
  const item = await TransportEnrollment.create(withBranch(req, {
    student: student._id,
    academicYear: year._id,
    route: String(route).trim(),
    frequency,
    amountPerPeriod: amount,
    startPeriod,
    createdBy: req.user._id,
  }));
  await recordAudit(withBranch(req, {
    user: req.user, action: 'CREATE', module: 'TRANSPORT', recordId: item._id,
    recordLabel: `${student.studentId} ${frequency} transport`,
    newValue: { student: student.studentId, route: item.route, frequency, amountPerPeriod: amount, startPeriod },
  }));
  res.status(201).json({ success: true, item: await item.populate([{ path: 'student', select: 'studentId firstName lastName' }, { path: 'academicYear', select: 'name terms' }]) });
});

export const deactivateTransportEnrollment = asyncHandler(async (req, res) => {
  const item = await TransportEnrollment.findOne(branchFilter(req, { _id: req.params.id }));
  if (!item) throw new ApiError(404, 'Transport enrollment not found');
  item.status = 'INACTIVE';
  await item.save();
  await recordAudit(withBranch(req, { user: req.user, action: 'ARCHIVE', module: 'TRANSPORT', recordId: item._id, recordLabel: item.route }));
  res.json({ success: true, item });
});

export const createTransportPayment = asyncHandler(async (req, res) => {
  const enrollment = await TransportEnrollment.findOne(branchFilter(req, { _id: req.params.id, status: 'ACTIVE' }))
    .populate({ path: 'student', select: 'studentId firstName lastName class' })
    .populate('academicYear', 'name terms');
  if (!enrollment) throw new ApiError(404, 'Active transport enrollment not found');
  const period = String(req.body.period || '').trim();
  const term = String(req.body.term || enrollment.academicYear.terms?.find((item) => item.status === 'ACTIVE')?.name || '').trim();
  const valid = enrollment.frequency === 'MONTHLY'
    ? monthIsDue(enrollment.startPeriod, period)
    : termIsDue(enrollment.academicYear, enrollment.startPeriod, period);
  if (!valid) throw new ApiError(400, 'This transport period is not due for the enrollment');
  if (!enrollment.academicYear.terms?.some((item) => item.name === term)) throw new ApiError(400, 'Select a valid academic term');

  const method = String(req.body.paymentMethod || '').trim().toUpperCase().replace(/[.\s-]+/g, '_');
  if (!METHODS.includes(method)) throw new ApiError(400, 'Select a valid payment method');
  if (!String(req.body.payerName || '').trim()) throw new ApiError(400, 'Enter who paid');
  if (!req.body.receivedDate) throw new ApiError(400, 'Received/acknowledged date is required');
  const amount = Number(req.body.amount);
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError(400, 'Enter a whole-number payment greater than zero');
  const paidAgg = await Payment.aggregate([
    { $match: branchFilter(req, { transportEnrollment: enrollment._id, transportPeriod: period, feeType: 'TRANSPORT', status: 'ACTIVE' }) },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const paid = paidAgg[0]?.total || 0;
  const balanceBefore = Math.max(0, enrollment.amountPerPeriod - paid);
  if (amount > balanceBefore) throw new ApiError(400, `Transport payment cannot exceed the remaining ${balanceBefore.toLocaleString()} RWF`);

  const paymentDate = normalizeDay(req.body.paymentDate);
  const receivedDate = normalizeDay(req.body.receivedDate);
  if (receivedDate < paymentDate) throw new ApiError(400, 'Received/acknowledged date cannot be before payment date');
  const dueDate = req.body.dueDate ? normalizeDay(req.body.dueDate) : null;
  if (balanceBefore > amount && !dueDate) throw new ApiError(400, 'Enter a date for the remaining transport balance');
  if (dueDate && dueDate < paymentDate) throw new ApiError(400, 'Due date cannot be before payment date');

  const prefix = (await Setting.get('receipt_prefix', 'RCT', req.branchId)) || 'RCT';
  const receiptNumber = `${prefix}-${paymentDate.getUTCFullYear()}-${pad(await nextSequence('receipt'), 6)}`;
  const item = await Payment.create(withBranch(req, {
    receiptNumber,
    student: enrollment.student._id,
    academicYear: enrollment.academicYear._id,
    term,
    feeType: 'TRANSPORT',
    transportEnrollment: enrollment._id,
    transportPeriod: period,
    amount,
    paymentMethod: method,
    payerName: String(req.body.payerName || '').trim(),
    paymentDate,
    receivedDate,
    dueDate,
    note: [enrollment.route, req.body.note].filter(Boolean).join(' · '),
    recordedBy: req.user._id,
    balanceBefore,
    balanceAfter: balanceBefore - amount,
  }));
  await recordAudit(withBranch(req, {
    user: req.user, action: 'CREATE_PAYMENT', module: 'PAYMENTS', recordId: item._id,
    recordLabel: receiptNumber,
    newValue: { student: enrollment.student.studentId, feeType: 'TRANSPORT', amount, route: enrollment.route, period, paymentMethod: method },
  }));
  res.status(201).json({ success: true, item: await item.populate([{ path: 'student', select: 'studentId firstName lastName class' }, { path: 'academicYear', select: 'name' }, { path: 'recordedBy', select: 'fullName username' }]) });
});
