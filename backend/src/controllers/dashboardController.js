import Student from '../models/Student.js';
import Payment from '../models/Payment.js';
import FeeStructure from '../models/FeeStructure.js';
import UniformIssuance from '../models/UniformIssuance.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import AcademicYear from '../models/AcademicYear.js';
import asyncHandler from '../utils/asyncHandler.js';
import Setting from '../models/Setting.js';
import { MEALS_FEE_PER_TERM_DEFAULT, paymentStatusFor } from '../services/feeService.js';
import { branchFilter } from '../utils/branch.js';

const FINANCE_ROLES = ['SUPER_ADMIN', 'ACCOUNTANT', 'BIG_BOSS'];

export async function resolveYearTerm(query, req) {
  let year = null;
  const base = branchFilter(req || { branchId: null });
  if (query.academicYear) year = await AcademicYear.findOne({ ...base, _id: query.academicYear });
  if (!year) year = (await AcademicYear.findOne({ ...base, isActive: true })) || (await AcademicYear.findOne(base).sort('-startDate'));
  if (!year) return { year: null, term: null };

  let term = query.term;
  if (!term) {
    const activeTerm = year.terms.find((t) => t.status === 'ACTIVE');
    term = activeTerm?.name || year.terms[0]?.name || null;
  }
  return { year, term };
}

function startOfTodayUTC() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

async function studentStatusCounts(req, year, term) {
  const studentFilter = branchFilter(req, { status: 'ACTIVE' });
  if (year) studentFilter.academicYear = year._id;

  const students = await Student.find(studentFilter).select('_id class academicYear term eatsAtSchool').lean();
  if (!students.length) {
    return { totalStudents: 0, paid: 0, partial: 0, unpaid: 0, expected: 0, collected: 0, outstanding: 0 };
  }

  const yearMatch = year ? { academicYear: year._id } : {};
  const mealFee = Number(await Setting.get('meal_fee_per_term', MEALS_FEE_PER_TERM_DEFAULT, req.branchId)) || MEALS_FEE_PER_TERM_DEFAULT;
  const bMatch = branchFilter(req);

  const [feeAgg, deferredTripAgg, mealAgg, uniformFeeAgg, payAgg, uniformPayAgg, tripPayAgg] = await Promise.all([
    FeeStructure.aggregate([
      { $match: { ...bMatch, status: 'ACTIVE', feeType: { $nin: ['UNIFORM', 'MEALS'] }, ...yearMatch } },
      { $group: { _id: { c: '$class', y: '$academicYear', t: '$term' }, total: { $sum: { $cond: [{ $and: [{ $eq: ['$feeType', 'TRIP'] }, { $ne: ['$activateAfterFirstPayment', false] }] }, 0, '$requiredAmount'] } } } },
    ]),
    FeeStructure.aggregate([
      { $match: { ...bMatch, status: 'ACTIVE', feeType: 'TRIP', activateAfterFirstPayment: { $ne: false }, ...yearMatch } },
      { $group: { _id: { c: '$class', y: '$academicYear', t: '$term' }, total: { $sum: '$requiredAmount' } } },
    ]),
    FeeStructure.aggregate([
      { $match: { ...bMatch, status: 'ACTIVE', feeType: 'MEALS', ...yearMatch } },
      { $group: { _id: { c: '$class', y: '$academicYear', t: '$term' }, total: { $sum: '$requiredAmount' } } },
    ]),
    FeeStructure.aggregate([
      { $match: { ...bMatch, status: 'ACTIVE', feeType: 'UNIFORM', ...yearMatch } },
      { $group: { _id: { c: '$class', y: '$academicYear', t: '$term' }, total: { $sum: '$requiredAmount' } } },
    ]),
    Payment.aggregate([
      { $match: { ...bMatch, status: 'ACTIVE', feeType: { $ne: 'UNIFORM' }, ...yearMatch } },
      { $group: { _id: { s: '$student', t: '$term' }, total: { $sum: '$amount' } } },
    ]),
    Payment.aggregate([
      { $match: { ...bMatch, status: 'ACTIVE', feeType: 'UNIFORM', ...yearMatch } },
      { $group: { _id: { s: '$student', t: '$term' }, total: { $sum: '$amount' } } },
    ]),
    Payment.aggregate([
      { $match: { ...bMatch, status: 'ACTIVE', feeType: 'TRIP', ...yearMatch } },
      { $group: { _id: { s: '$student', t: '$term' }, total: { $sum: '$amount' } } },
    ]),
  ]);

  const requiredByKey = new Map(feeAgg.map((f) => [`${f._id.c}|${f._id.y}|${f._id.t}`, f.total]));
  const deferredTripByKey = new Map(deferredTripAgg.map((f) => [`${f._id.c}|${f._id.y}|${f._id.t}`, f.total]));
  const mealsByKey = new Map(mealAgg.map((f) => [`${f._id.c}|${f._id.y}|${f._id.t}`, f.total]));
  const uniformRequiredByKey = new Map(uniformFeeAgg.map((f) => [`${f._id.c}|${f._id.y}|${f._id.t}`, f.total]));
  const paidByKey = new Map(payAgg.map((p) => [`${p._id.s}|${p._id.t}`, p.total]));
  const uniformPaidByKey = new Map(uniformPayAgg.map((p) => [`${p._id.s}|${p._id.t}`, p.total]));
  const tripPaidByKey = new Map(tripPayAgg.map((p) => [`${p._id.s}|${p._id.t}`, p.total]));

  let paid = 0;
  let partial = 0;
  let unpaid = 0;
  let expected = 0;
  let collected = 0;
  let outstanding = 0;

  for (const s of students) {
    // Prefer the dashboard-selected term so whole-year students (and legacy term-bound students)
    // are evaluated against the term being viewed.
    const studentTerm = term || s.term || '';
    const key = `${s.class}|${s.academicYear}|${studentTerm}`;
    const coreRequired = requiredByKey.get(key) || 0;
    const mealRequired = mealsByKey.has(key) ? mealsByKey.get(key) : (s.eatsAtSchool ? mealFee : 0);
    const uniformPaid = uniformPaidByKey.get(`${s._id}|${studentTerm}`) || 0;
    const uniformRequired = uniformPaid > 0 ? (uniformRequiredByKey.get(key) || 0) : 0;
    const tripRequired = tripPaidByKey.get(`${s._id}|${studentTerm}`) > 0 ? (deferredTripByKey.get(key) || 0) : 0;
    const required = coreRequired + tripRequired + mealRequired + uniformRequired;
    const paidAmount = (paidByKey.get(`${s._id}|${studentTerm}`) || 0) + uniformPaid;
    expected += required;
    collected += paidAmount;
    outstanding += required - paidAmount;
    if (required === 0) continue;
    const status = paymentStatusFor(required, paidAmount);
    if (status === 'PAID' || status === 'OVERPAID') paid += 1;
    else if (status === 'PARTIALLY_PAID') partial += 1;
    else unpaid += 1;
  }

  return { totalStudents: students.length, paid, partial, unpaid, expected, collected, outstanding };
}

async function commonStats(req, user, year, term) {
  const startOfToday = startOfTodayUTC();
  const b = branchFilter(req);
  const bPay = branchFilter(req, { status: 'ACTIVE' });

  const [todayAgg, allAgg, uniformIssued, unread, recentPayments, recentAudit, users] =
    await Promise.all([
      Payment.aggregate([
        { $match: { ...bPay, paymentDate: { $gte: startOfToday } } },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
      year && term
        ? Payment.aggregate([
            { $match: { ...bPay, academicYear: year._id, term } },
            { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      UniformIssuance.countDocuments(branchFilter(req, year && term ? { academicYear: year._id, term } : {})),
      Notification.countDocuments({ ...b, audience: user._id, readBy: { $ne: user._id } }),
      Payment.find({ ...bPay })
        .populate({ path: 'student', select: 'studentId firstName lastName' })
        .populate('recordedBy', 'fullName username')
        .sort('-paymentDate')
        .limit(6),
      AuditLog.find(b).populate('user', 'fullName username role').sort('-createdAt').limit(6),
      user.role === 'SUPER_ADMIN' ? User.countDocuments({ ...b, status: 'ACTIVE' }) : Promise.resolve(undefined),
    ]);

  const feeMatch = branchFilter(req, { status: 'ACTIVE', feeType: { $nin: ['UNIFORM', 'MEALS'] }, ...(year ? { academicYear: year._id } : {}), ...(term ? { term } : {}) });
  const feeCounts = await FeeStructure.aggregate([
    { $match: feeMatch },
    { $group: { _id: null, total: { $sum: '$requiredAmount' } } },
  ]);

  return {
    todayCollection: todayAgg[0]?.total || 0,
    todayPayments: todayAgg[0]?.count || 0,
    termCollection: allAgg[0]?.total || 0,
    termPayments: allAgg[0]?.count || 0,
    uniformIssued,
    unreadNotifications: unread,
    recentPayments,
    recentAudit,
    activeUsers: users,
    feeStructureTotal: feeCounts[0]?.total || 0,
    academicYear: year ? { id: year._id, name: year.name } : null,
    term,
  };
}

export const getDashboard = asyncHandler(async (req, res) => {
  const { year, term } = await resolveYearTerm(req.query, req);
  const role = req.user.role;
  const common = await commonStats(req, req.user, year, term);
  const payload = { success: true, role, ...common };

  if (FINANCE_ROLES.includes(role)) {
    const finances = await studentStatusCounts(req, year, term);
    payload.finances = finances;
    payload.collectionRate = finances.expected > 0 ? Math.round((finances.collected / finances.expected) * 100) : 0;
  }

  if (role === 'SUPER_ADMIN') {
    const [studentsAll, notifications] = await Promise.all([
      Student.countDocuments(branchFilter(req, { status: 'ACTIVE' })),
      Notification.find(branchFilter(req)).sort('-createdAt').limit(6),
    ]);
    payload.totalStudentsAll = studentsAll;
    payload.recentNotifications = notifications;
  }

  res.json(payload);
});
