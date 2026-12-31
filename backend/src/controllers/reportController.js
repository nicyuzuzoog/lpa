import mongoose from 'mongoose';
import Payment from '../models/Payment.js';
import Student from '../models/Student.js';
import FeeStructure from '../models/FeeStructure.js';
import UniformItem from '../models/UniformItem.js';
import UniformIssuance from '../models/UniformIssuance.js';
import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import { batchFeeSummaries, getStudentFeeSummary } from '../services/feeService.js';
import { resolveYearTerm } from './dashboardController.js';
import { branchFilter } from '../utils/branch.js';

function dateRangeFilter(req) {
  const filter = branchFilter(req);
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
  return filter;
}

async function basePaymentMatch(req) {
  const { year, term } = await resolveYearTerm(req.query, req);
  const match = branchFilter(req, { status: 'ACTIVE' });
  if (year) match.academicYear = year._id;
  if (term && !req.query.allTerms) match.term = term;
  if (req.query.feeType) match.feeType = req.query.feeType;
  if (req.query.paymentMethod) match.paymentMethod = req.query.paymentMethod;
  if (req.query.class) {
    const students = await Student.find(branchFilter(req, { class: req.query.class })).select('_id');
    match.student = { $in: students.map((s) => s._id) };
  }
  return { match: { ...match, ...dateRangeFilter(req) }, year, term };
}

export const collectionByPeriod = asyncHandler(async (req, res) => {
  const period = req.query.period || 'daily';
  const groupFormat = period === 'monthly' ? '%Y-%m' : period === 'weekly' ? '%G-W%V' : '%Y-%m-%d';
  const { match } = await basePaymentMatch(req);

  const rows = await Payment.aggregate([
    { $match: match },
    { $group: { _id: { $dateToString: { format: groupFormat, date: '$paymentDate' } }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);

  const totals = rows.reduce((a, r) => ({ total: a.total + r.total, count: a.count + r.count }), { total: 0, count: 0 });
  res.json({ success: true, period, rows, totals });
});

export const breakdown = asyncHandler(async (req, res) => {
  const { match } = await basePaymentMatch(req);
  const dimension = req.query.dimension || 'feeType';

  if (dimension === 'class') {
    const byClass = await Payment.aggregate([
      { $match: match },
      { $lookup: { from: 'students', localField: 'student', foreignField: '_id', as: 'student' } },
      { $unwind: '$student' },
      { $group: { _id: '$student.class', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $lookup: { from: 'schoolclasses', localField: '_id', foreignField: '_id', as: 'cls' } },
      { $unwind: { path: '$cls', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, key: '$cls.name', total: 1, count: 1 } },
      { $sort: { total: -1 } },
    ]);
    return res.json({ success: true, dimension, rows: byClass });
  }

  const allowed = {
    feeType: '$feeType',
    paymentMethod: '$paymentMethod',
    status: '$status',
    term: '$term',
  };
  if (!allowed[dimension]) throw new ApiError(400, 'Invalid dimension');

  const rows = await Payment.aggregate([
    { $match: match },
    { $group: { _id: allowed[dimension], total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { total: -1 } },
  ]);

  res.json({ success: true, dimension, rows: rows.map((r) => ({ ...r, key: r._id })) });
});

export const outstandingBalances = asyncHandler(async (req, res) => {
  const { year, term } = await resolveYearTerm(req.query, req);
  const filter = branchFilter(req, { status: 'ACTIVE' });
  if (year) filter.academicYear = year._id;
  if (term) filter.term = term;
  if (req.query.class) filter.class = req.query.class;

  const students = await Student.find(filter).populate('class', 'name').populate('academicYear', 'name');
  const summaries = await batchFeeSummaries(students);
  const rows = [];
  for (const s of students) {
    const summary = summaries.get(String(s._id));
    if (!summary) continue;
    if (summary.totalRequired === 0 && summary.totalPaid === 0) continue;
    rows.push({
      studentId: s.studentId,
      name: `${s.firstName} ${s.lastName}`,
      class: s.class?.name,
      academicYear: s.academicYear?.name,
      term: s.term,
      required: summary.totalRequired,
      paid: summary.totalPaid,
      balance: summary.totalBalance,
      status: summary.overallStatus,
    });
  }

  const filtered = req.query.status ? rows.filter((r) => r.status === req.query.status) : rows;
  const totals = filtered.reduce(
    (a, r) => ({ required: a.required + r.required, paid: a.paid + r.paid, balance: a.balance + r.balance }),
    { required: 0, paid: 0, balance: 0 }
  );

  res.json({ success: true, items: filtered, totals });
});

export const studentStatement = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.studentId)) throw new ApiError(404, 'Student not found');
  const student = await Student.findOne(branchFilter(req, { _id: req.params.studentId }))
    .populate('class', 'name')
    .populate('academicYear', 'name');
  if (!student) throw new ApiError(404, 'Student not found');

  const filter = branchFilter(req, { student: student._id, status: { $ne: 'VOID' } });
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.term) filter.term = req.query.term;

  const [payments, summary] = await Promise.all([
    Payment.find(filter).sort('paymentDate').populate('recordedBy', 'fullName username'),
    getStudentFeeSummary(student),
  ]);

  res.json({ success: true, student, payments, summary });
});

export const uniformReport = asyncHandler(async (req, res) => {
  const { year, term } = await resolveYearTerm(req.query, req);
  const match = branchFilter(req);
  if (year) match.academicYear = year._id;
  if (term) match.term = term;
  if (req.query.student) {
    if (!mongoose.isValidObjectId(req.query.student)) throw new ApiError(400, 'Invalid student identifier');
    match.student = new mongoose.Types.ObjectId(req.query.student);
  }

  const uniformPayments = await Payment.aggregate([
    { $match: { ...match, feeType: 'UNIFORM', status: 'ACTIVE' } },
    { $group: { _id: '$student', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $lookup: { from: 'students', localField: '_id', foreignField: '_id', as: 'student' } },
    { $unwind: { path: '$student', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        studentId: '$student.studentId',
        name: { $concat: ['$student.firstName', ' ', '$student.lastName'] },
        total: 1,
        count: 1,
      },
    },
    { $sort: { name: 1 } },
  ]);

  const [stock, receipts] = await Promise.all([
    UniformItem.find(branchFilter(req, { status: 'ACTIVE' })).sort({ name: 1, size: 1 }),
    UniformIssuance.find(branchFilter(req, {
      ...(year ? { academicYear: year._id } : {}),
      ...(term ? { term } : {}),
      ...(req.query.student ? { student: req.query.student } : {}),
      status: { $in: ['ISSUED', 'PARTIALLY_RETURNED'] },
    }))
      .populate({ path: 'student', select: 'studentId firstName lastName class', populate: { path: 'class', select: 'name' } })
      .populate('academicYear', 'name')
      .populate('issuedBy', 'fullName username')
      .sort('-createdAt'),
  ]);
  const distributions = receipts.map((receipt) => ({
    _id: receipt._id,
    student: receipt.student,
    academicYear: receipt.academicYear,
    term: receipt.term,
    date: receipt.createdAt,
    status: receipt.status,
    issuedBy: receipt.issuedBy,
    items: receipt.items,
    total: (receipt.items || []).reduce((sum, item) => sum + Number(item.amount || 0), 0),
  }));
  const collected = uniformPayments.reduce((a, r) => a + r.total, 0);

  res.json({
    success: true,
    payments: uniformPayments,
    receipts: distributions,
    stock,
    totals: {
      collected,
      paidValue: collected,
      studentsPaid: uniformPayments.length,
      stockRemaining: stock.reduce((a, s) => a + s.quantityRemaining, 0),
      stockIssued: stock.reduce((a, s) => a + s.quantityIssued, 0),
    },
  });
});

export const feeStructuresReport = asyncHandler(async (req, res) => {
  const { year, term } = await resolveYearTerm(req.query, req);
  const filter = branchFilter(req, { status: 'ACTIVE' });
  if (year) filter.academicYear = year._id;
  if (term) filter.term = term;

  const rows = await FeeStructure.find(filter)
    .populate('class', 'name')
    .populate('academicYear', 'name')
    .sort({ term: 1, feeType: 1 });

  res.json({ success: true, rows, total: rows.reduce((a, r) => a + r.requiredAmount, 0) });
});


export const dailyPayments = asyncHandler(async (req, res) => {
  const date = req.query.date ? new Date(req.query.date) : new Date();
  if (Number.isNaN(date.getTime())) throw new ApiError(400, 'Invalid date');
  const start = new Date(date); start.setHours(0, 0, 0, 0);
  const end = new Date(date); end.setHours(23, 59, 59, 999);
  const match = branchFilter(req, { status: 'ACTIVE', paymentDate: { $gte: start, $lte: end } });
  if (req.query.paymentMethod) match.paymentMethod = req.query.paymentMethod;
  if (req.query.feeType) match.feeType = req.query.feeType;
  const items = await Payment.find(match)
    .populate({ path: 'student', select: 'studentId firstName lastName class', populate: { path: 'class', select: 'name' } })
    .populate('academicYear', 'name')
    .populate('recordedBy', 'fullName username')
    .sort({ paymentDate: -1, createdAt: -1 });
  const total = items.reduce((a, p) => a + Number(p.amount || 0), 0);
  const methodTotals = Object.values(items.reduce((acc, payment) => {
    const method = payment.paymentMethod || 'OTHER';
    if (!acc[method]) acc[method] = { method, total: 0, count: 0 };
    acc[method].total += Number(payment.amount || 0);
    acc[method].count += 1;
    return acc;
  }, {})).sort((a, b) => b.total - a.total);
  const latestBalanceByObligation = new Map();
  for (const payment of [...items].sort((a, b) => new Date(b.paymentDate) - new Date(a.paymentDate))) {
    const key = [payment.student?._id, payment.feeType, payment.academicYear?._id, payment.term, payment.transportEnrollment, payment.transportPeriod].join('|');
    if (!latestBalanceByObligation.has(key)) latestBalanceByObligation.set(key, Math.max(0, Number(payment.balanceAfter || 0)));
  }
  const remainingBalance = [...latestBalanceByObligation.values()].reduce((sum, amount) => sum + amount, 0);
  const totalsByChannel = {
    cash: methodTotals.filter((row) => row.method === 'CASH').reduce((sum, row) => sum + row.total, 0),
    momo: methodTotals.filter((row) => ['MOBILE_MONEY', 'MOMO_PASTER', 'MOMO_M_PASTER'].includes(row.method)).reduce((sum, row) => sum + row.total, 0),
    bank: methodTotals.filter((row) => ['BANK', 'BANK_OF_KIGALI', 'EQUITY_BANK'].includes(row.method)).reduce((sum, row) => sum + row.total, 0),
    other: methodTotals.filter((row) => !['CASH', 'MOBILE_MONEY', 'MOMO_PASTER', 'MOMO_M_PASTER', 'BANK', 'BANK_OF_KIGALI', 'EQUITY_BANK'].includes(row.method)).reduce((sum, row) => sum + row.total, 0),
    remainingBalance,
  };
  const byRecorder = Object.values(items.reduce((acc, p) => {
    const key = String(p.recordedBy?._id || 'unknown');
    const name = p.recordedBy?.fullName || p.recordedBy?.username || 'Unknown';
    if (!acc[key]) acc[key] = { name, total: 0, count: 0 };
    acc[key].total += Number(p.amount || 0);
    acc[key].count += 1;
    return acc;
  }, {})).sort((a, b) => b.total - a.total);
  res.json({ success: true, date: start.toISOString(), items, total, count: items.length, methodTotals, totalsByChannel, byRecorder });
});
