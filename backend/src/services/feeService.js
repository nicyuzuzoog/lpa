import FeeStructure from '../models/FeeStructure.js';
import Payment from '../models/Payment.js';
import Setting from '../models/Setting.js';
import UniformEntitlement from '../models/UniformEntitlement.js';
import UniformItem from '../models/UniformItem.js';
import TransportEnrollment from '../models/TransportEnrollment.js';

export function paymentStatusFor(required, paid) {
  if (paid <= 0) return 'UNPAID';
  if (paid < required) return 'PARTIALLY_PAID';
  if (paid === required) return 'PAID';
  return 'OVERPAID';
}

// Uniform is optional until the student makes a uniform payment.
export const OPTIONAL_FEE_TYPES = ['UNIFORM'];

// Classes can have a MEALS fee structure per term. The setting is the fallback
// for students marked as eating at school when their class has no such structure.
export const MEALS_FEE_PER_TERM_DEFAULT = 40000;

// Per-student fee override (discount): when set on the student it replaces the
// standard amount (class fee structure / setting) for that fee type.
export function feeOverrideFor(student, feeType) {
  const raw = student?.feeOverrides?.[feeType];
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function newcomerFeeFor(student) {
  const charge = Math.max(0, Number(student?.newcomerCharge) || 0);
  return charge > 0 ? charge : 0;
}

export async function mealsRequiredFor(student, termOverride = null) {
  const academicYearId = student.academicYear?._id || student.academicYear;
  const classId = student.class?._id || student.class;
  const term = termOverride || student.term;
  const structure = await FeeStructure.findOne({ academicYear: academicYearId, class: classId, term, feeType: 'MEALS', status: 'ACTIVE' }).lean();
  const override = feeOverrideFor(student, 'MEALS');
  if (override !== null) return override;
  if (structure) return Number(structure.requiredAmount) || 0;
  if (!student.eatsAtSchool) return 0;
  const value = await Setting.get('meal_fee_per_term', MEALS_FEE_PER_TERM_DEFAULT, student.branch?._id || student.branch || null);
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : MEALS_FEE_PER_TERM_DEFAULT;
}

// Priority when allocating money a family has paid:
// meals first, then school supplies (materials), tuition last.
const ALLOCATION_ORDER = ['MEALS', 'MATERIALS', 'OTHER', 'SCHOOL_FEES'];

function allocateWaterfall(obligations, totalPaid) {
  const ordered = ALLOCATION_ORDER.map((t) => obligations.find((o) => o.feeType === t)).filter(Boolean);
  for (const o of obligations) if (!ordered.includes(o)) ordered.push(o);
  const result = {};
  let remaining = totalPaid;
  // The lowest-priority obligation absorbs any overpayment so a family's extra
  // money is still visible. MEALS is a fixed charge and must never be shown as
  // overpaid, so it is never the absorber (its share is capped at its required).
  let absorber = ordered.length ? ordered[ordered.length - 1] : null;
  if (absorber && absorber.feeType === 'MEALS') absorber = null;
  ordered.forEach((o) => {
    const applied = o === absorber ? remaining : Math.min(remaining, o.required);
    result[o.feeType] = applied;
    remaining -= applied;
  });
  return result;
}

async function obligationsFor(student, termOverride = null) {
  const academicYearId = student.academicYear?._id || student.academicYear;
  const classId = student.class?._id || student.class;
  const term = termOverride || student.term;
  const [structures, mealsSetting] = await Promise.all([
    FeeStructure.find({
      academicYear: academicYearId,
      term,
      class: classId,
      status: 'ACTIVE',
    }).populate('class', 'name').lean(),
    Setting.get('meal_fee_per_term', MEALS_FEE_PER_TERM_DEFAULT, student.branch?._id || student.branch || null),
  ]);
  const mealsPerTermFallback = Number.isFinite(Number(mealsSetting)) && Number(mealsSetting) > 0 ? Number(mealsSetting) : MEALS_FEE_PER_TERM_DEFAULT;
  const mealsStructure = structures.find((s) => s.feeType === 'MEALS');
  const mealsOverride = feeOverrideFor(student, 'MEALS');
  const mealsStandard = mealsStructure ? mealsStructure.requiredAmount : mealsPerTermFallback;
  const mealsRequired = mealsOverride ?? (mealsStructure ? mealsStandard : student.eatsAtSchool ? mealsStandard : 0);

  const obligations = [];
  const newcomerExtra = newcomerFeeFor(student);
  if (mealsRequired > 0) {
    obligations.push({ feeType: 'MEALS', required: mealsRequired, standardAmount: mealsStandard });
  }
  for (const s of structures) {
    if (s.feeType === 'MEALS' || s.feeType === 'TRIP' || OPTIONAL_FEE_TYPES.includes(s.feeType)) continue;
    // Apply the student's personal fee override (discount), if any.
    const override = feeOverrideFor(student, s.feeType);
    const schoolNewcomerExtra = s.feeType === 'SCHOOL_FEES' ? newcomerExtra : 0;
    obligations.push({
      feeType: s.feeType,
      required: (override ?? s.requiredAmount) + schoolNewcomerExtra,
      standardAmount: s.requiredAmount + schoolNewcomerExtra,
      newcomerExtra: schoolNewcomerExtra,
    });
  }
  if (newcomerExtra > 0 && !structures.some((s) => s.feeType === 'SCHOOL_FEES')) {
    obligations.push({ feeType: 'SCHOOL_FEES', required: newcomerExtra, standardAmount: newcomerExtra, newcomerExtra });
  }
  return { structures, mealsRequired, obligations, mealsStandard };
}

// How much of the family's money has been allocated to this fee type after
// applying the meals-first waterfall (uniform and trip payments are tracked directly).
export async function allocatedPaidFor(student, feeType, { excludePaymentId = null, extraAmount = 0, term: termOverride = null } = {}) {
  const academicYearId = student.academicYear?._id || student.academicYear;
  const term = termOverride || student.term;
  if (feeType === 'TRIP') {
    const match = { student: student._id, academicYear: academicYearId, term, feeType: 'TRIP', status: 'ACTIVE' };
    if (excludePaymentId) match._id = { $ne: excludePaymentId };
    const [paidAgg, structure] = await Promise.all([
      Payment.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
      FeeStructure.exists({ academicYear: academicYearId, term, class: student.class?._id || student.class, feeType: 'TRIP', status: 'ACTIVE' }),
    ]);
    return structure ? (paidAgg[0]?.total || 0) + Number(extraAmount || 0) : 0;
  }
  const match = {
    student: student._id,
    academicYear: academicYearId,
    term,
    status: 'ACTIVE',
    feeType: { $nin: ['UNIFORM', 'TRIP', 'TRANSPORT'] },
  };
  if (excludePaymentId) match._id = { $ne: excludePaymentId };

  const [{ obligations }, agg] = await Promise.all([
    obligationsFor(student, term),
    Payment.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
  ]);
  if (!obligations.some((o) => o.feeType === feeType)) return 0;
  const total = (agg[0]?.total || 0) + Number(extraAmount || 0);
  return allocateWaterfall(obligations, total)[feeType] || 0;
}

export async function getStudentFeeSummary(student, { feeType = null, term: termOverride = null } = {}) {
  const academicYearId = student.academicYear?._id || student.academicYear;
  const term = termOverride || student.term;
  const mealsOverride = feeOverrideFor(student, 'MEALS');
  const { structures, mealsRequired, obligations } = await obligationsFor(student, term);

  const paidAgg = await Payment.aggregate([
    {
      $match: {
        student: student._id,
        academicYear: academicYearId,
        term,
        status: 'ACTIVE',
      },
    },
    { $group: { _id: '$feeType', paid: { $sum: '$amount' } } },
  ]);
  const paidMap = Object.fromEntries(paidAgg.map((p) => [p._id, p.paid]));
  const totalNonUniformPaid = Object.entries(paidMap)
    .filter(([type]) => type !== 'UNIFORM' && type !== 'TRIP' && type !== 'TRANSPORT')
    .reduce((a, [, amount]) => a + amount, 0);
  const allocation = allocateWaterfall(obligations, totalNonUniformPaid);

  const rows = [];
  if ((!feeType || feeType === 'MEALS') && (mealsRequired > 0 || feeType === 'MEALS')) {
    const paid = allocation.MEALS || 0;
    const standard = obligations.find((o) => o.feeType === 'MEALS')?.standardAmount ?? mealsRequired;
    rows.push({
      feeType: 'MEALS',
      required: mealsRequired,
      standardAmount: standard,
      discounted: mealsOverride !== null && mealsRequired < standard,
      paid,
      balance: mealsRequired - paid,
      status: paymentStatusFor(mealsRequired, paid),
      className: structures[0]?.class?.name,
      optional: false,
    });
  }

  if (!feeType || feeType === 'UNIFORM') {
    const uniformStructure = structures.find((structure) => structure.feeType === 'UNIFORM');
    const uniformPaid = paidMap.UNIFORM || 0;
    rows.push({
      feeType: 'UNIFORM',
      required: uniformPaid,
      standardAmount: uniformStructure?.requiredAmount || 0,
      discounted: false,
      paid: uniformPaid,
      balance: 0,
      status: paymentStatusFor(uniformPaid, uniformPaid),
      className: uniformStructure?.class?.name,
      optional: true,
    });
  }

  for (const s of structures) {
    if (feeType && s.feeType !== feeType) continue;
    if (s.feeType === 'UNIFORM') continue;
    // Trip is tracked per its own payments (never part of the waterfall).
    const ob = obligations.find((o) => o.feeType === s.feeType);
    const paid = s.feeType === 'TRIP' ? paidMap.TRIP || 0 : allocation[s.feeType] || 0;
    let required = ob?.required ?? s.requiredAmount;
    // Trip structures created before this flag existed are optional by default:
    // only a student who pays toward the trip should incur its expected charge.
    const activateAfterFirstPayment = s.feeType === 'TRIP' && s.activateAfterFirstPayment !== false;
    if (activateAfterFirstPayment && paid <= 0) required = 0;
    rows.push({
      feeType: s.feeType,
      required,
      newcomerExtra: ob?.newcomerExtra || 0,
      chargeAmount: activateAfterFirstPayment && paid <= 0 ? s.requiredAmount : required,
      standardAmount: ob?.standardAmount ?? s.requiredAmount,
      discounted: feeOverrideFor(student, s.feeType) !== null && required < (ob?.standardAmount ?? s.requiredAmount),
      paid,
      balance: required - paid,
      status: paymentStatusFor(required, paid),
      className: s.class?.name,
      optional: OPTIONAL_FEE_TYPES.includes(s.feeType) || activateAfterFirstPayment,
      activationAfterFirstPayment: activateAfterFirstPayment,
    });
  }

  if (!feeType || feeType === 'TRANSPORT') {
    const enrollment = await TransportEnrollment.findOne({
      student: student._id,
      academicYear: academicYearId,
      status: 'ACTIVE',
    }).lean();
    if (enrollment) {
      const month = new Date().toISOString().slice(0, 7);
      const period = enrollment.frequency === 'MONTHLY' ? month : term;
      const terms = student.academicYear?.terms || [];
      const startTermIndex = terms.findIndex((item) => item.name === enrollment.startPeriod);
      const currentTermIndex = terms.findIndex((item) => item.name === period);
      const due = enrollment.frequency === 'MONTHLY'
        ? period >= enrollment.startPeriod
        : startTermIndex >= 0 && currentTermIndex >= startTermIndex;
      const transportPaidAgg = due ? await Payment.aggregate([
        { $match: { student: student._id, transportEnrollment: enrollment._id, transportPeriod: period, feeType: 'TRANSPORT', status: 'ACTIVE' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]) : [];
      const paid = transportPaidAgg[0]?.total || 0;
      const required = due ? enrollment.amountPerPeriod : 0;
      rows.push({
        feeType: 'TRANSPORT',
        required,
        standardAmount: enrollment.amountPerPeriod,
        paid,
        balance: Math.max(0, required - paid),
        status: due ? paymentStatusFor(required, paid) : 'NOT_DUE',
        optional: true,
        route: enrollment.route,
        period,
        frequency: enrollment.frequency,
        transportEnrollment: enrollment._id,
        due,
      });
    }
  }

  const newcomerExtra = newcomerFeeFor(student);
  if (newcomerExtra > 0 && !structures.some((s) => s.feeType === 'SCHOOL_FEES') && (!feeType || feeType === 'SCHOOL_FEES')) {
    const obligation = obligations.find((row) => row.feeType === 'SCHOOL_FEES');
    const required = obligation?.required || newcomerExtra;
    const paid = allocation.SCHOOL_FEES || 0;
    rows.push({
      feeType: 'SCHOOL_FEES', required, standardAmount: required, newcomerExtra,
      discounted: false, paid, balance: required - paid,
      status: paymentStatusFor(required, paid), optional: false,
    });
  }

  // Uniform never drives the student's core balance or overall status.
  const billable = rows.filter((r) => r.feeType !== 'UNIFORM');
  const required = billable.reduce((a, r) => a + r.required, 0);
  const paid = billable.reduce((a, r) => a + r.paid, 0);

  return {
    rows,
    totalRequired: required,
    totalPaid: paid,
    totalBalance: required - paid,
    overallStatus: required === 0 ? 'UNPAID' : paymentStatusFor(required, paid),
  };
}

// Batch version of getStudentFeeSummary for list endpoints: 3 queries total
// (setting + fee structures + one payments aggregate) instead of ~3 per student.
export async function batchFeeSummaries(students, { term: termOverride = null } = {}) {
  const result = new Map();
  if (!students.length) return result;

  const studentBranch = students[0]?.branch?._id || students[0]?.branch || null;
  const mealSetting = await Setting.get('meal_fee_per_term', MEALS_FEE_PER_TERM_DEFAULT, studentBranch);
  const mealsPerTerm = Number.isFinite(Number(mealSetting)) && Number(mealSetting) > 0 ? Number(mealSetting) : MEALS_FEE_PER_TERM_DEFAULT;

  const combos = new Map();
  for (const s of students) {
    const y = s.academicYear?._id || s.academicYear;
    const c = s.class?._id || s.class;
    const term = termOverride || s.term;
    if (!y || !c || !term) continue;
    combos.set(`${y}|${term}|${c}`, { academicYear: y, term, class: c });
  }

  const structures = combos.size
    ? await FeeStructure.find({
        status: 'ACTIVE',
        $or: [...combos.values()],
      }).populate('class', 'name').lean()
    : [];

  const structsByKey = new Map();
  for (const st of structures) {
    const key = `${st.academicYear}|${st.term}|${st.class?._id || st.class}`;
    if (!structsByKey.has(key)) structsByKey.set(key, []);
    structsByKey.get(key).push(st);
  }

  const paidAgg = await Payment.aggregate([
    { $match: { student: { $in: students.map((s) => s._id) }, status: 'ACTIVE' } },
    { $group: { _id: { student: '$student', academicYear: '$academicYear', term: '$term', feeType: '$feeType' }, paid: { $sum: '$amount' } } },
  ]);
  const paidByStudent = new Map();
  for (const p of paidAgg) {
    const key = `${p._id.student}|${p._id.academicYear}|${p._id.term}`;
    if (!paidByStudent.has(key)) paidByStudent.set(key, {});
    const m = paidByStudent.get(key);
    m[p._id.feeType] = (m[p._id.feeType] || 0) + p.paid;
  }

  for (const s of students) {
    const y = s.academicYear?._id || s.academicYear;
    const c = s.class?._id || s.class;
    const term = termOverride || s.term || '';
    const sts = structsByKey.get(`${y}|${term}|${c}`) || [];
    const mealsStructure = sts.find((st) => st.feeType === 'MEALS');
    const mealsStandard = mealsStructure ? mealsStructure.requiredAmount : mealsPerTerm;
    const mealsOverride = feeOverrideFor(s, 'MEALS');
    const mealsRequired = mealsOverride ?? (mealsStructure ? mealsStandard : s.eatsAtSchool ? mealsStandard : 0);

    const obligations = [];
    if (mealsRequired > 0) obligations.push({ feeType: 'MEALS', required: mealsRequired, standardAmount: mealsStandard });
    for (const st of sts) {
      if (st.feeType === 'MEALS' || st.feeType === 'TRIP' || OPTIONAL_FEE_TYPES.includes(st.feeType)) continue;
      const override = feeOverrideFor(s, st.feeType);
      obligations.push({
        feeType: st.feeType,
        required: (override ?? st.requiredAmount) + (st.feeType === 'SCHOOL_FEES' ? newcomerFeeFor(s) : 0),
        standardAmount: st.requiredAmount + (st.feeType === 'SCHOOL_FEES' ? newcomerFeeFor(s) : 0),
        newcomerExtra: st.feeType === 'SCHOOL_FEES' ? newcomerFeeFor(s) : 0,
      });
    }
    const newcomerExtra = newcomerFeeFor(s);
    if (newcomerExtra > 0 && !sts.some((st) => st.feeType === 'SCHOOL_FEES')) {
      obligations.push({ feeType: 'SCHOOL_FEES', required: newcomerExtra, standardAmount: newcomerExtra, newcomerExtra });
    }

    const paidMap = paidByStudent.get(`${s._id}|${y}|${term}`) || {};
    const totalNonUniformPaid = Object.entries(paidMap)
      .filter(([type]) => type !== 'UNIFORM' && type !== 'TRIP' && type !== 'TRANSPORT')
      .reduce((a, [, amount]) => a + amount, 0);
    const allocation = allocateWaterfall(obligations, totalNonUniformPaid);

    const rows = [];
    if (mealsRequired > 0) {
      const paid = allocation.MEALS || 0;
      rows.push({
        feeType: 'MEALS',
        required: mealsRequired,
        standardAmount: mealsStandard,
        discounted: mealsOverride !== null && mealsRequired < mealsStandard,
        paid,
        balance: mealsRequired - paid,
        status: paymentStatusFor(mealsRequired, paid),
        className: sts[0]?.class?.name,
        optional: false,
      });
    }
    for (const st of sts) {
      const ob = obligations.find((o) => o.feeType === st.feeType);
      let required = ob?.required ?? st.requiredAmount;
      if (st.feeType === 'UNIFORM') continue;
      const paid = st.feeType === 'TRIP' ? paidMap[st.feeType] || 0 : allocation[st.feeType] || 0;
      const activateAfterFirstPayment = st.feeType === 'TRIP' && st.activateAfterFirstPayment !== false;
      if (activateAfterFirstPayment && paid <= 0) required = 0;
      rows.push({
        feeType: st.feeType,
        required,
        newcomerExtra: ob?.newcomerExtra || 0,
        chargeAmount: activateAfterFirstPayment && paid <= 0 ? st.requiredAmount : required,
        standardAmount: ob?.standardAmount ?? st.requiredAmount,
        discounted: feeOverrideFor(s, st.feeType) !== null && required < (ob?.standardAmount ?? st.requiredAmount),
        paid,
        balance: required - paid,
        status: paymentStatusFor(required, paid),
        className: st.class?.name,
        optional: OPTIONAL_FEE_TYPES.includes(st.feeType) || activateAfterFirstPayment,
        activationAfterFirstPayment: activateAfterFirstPayment,
      });
    }

    if (newcomerExtra > 0 && !sts.some((st) => st.feeType === 'SCHOOL_FEES')) {
      const obligation = obligations.find((row) => row.feeType === 'SCHOOL_FEES');
      const required = obligation?.required || newcomerExtra;
      const schoolPaid = allocation.SCHOOL_FEES || 0;
      rows.push({
        feeType: 'SCHOOL_FEES', required, standardAmount: required, newcomerExtra,
        discounted: false, paid: schoolPaid, balance: required - schoolPaid,
        status: paymentStatusFor(required, schoolPaid), optional: false,
      });
    }

    const uniformStructure = sts.find((st) => st.feeType === 'UNIFORM');
    const uniformPaid = paidMap.UNIFORM || 0;
    rows.push({
      feeType: 'UNIFORM',
      required: uniformPaid,
      standardAmount: uniformStructure?.requiredAmount || 0,
      discounted: false,
      paid: uniformPaid,
      balance: 0,
      status: paymentStatusFor(uniformPaid, uniformPaid),
      className: uniformStructure?.class?.name,
      optional: true,
    });

    const billable = rows.filter((r) => r.feeType !== 'UNIFORM');
    const required = billable.reduce((a, r) => a + r.required, 0);
    const paid = billable.reduce((a, r) => a + r.paid, 0);

    result.set(String(s._id), {
      rows,
      totalRequired: required,
      totalPaid: paid,
      totalBalance: required - paid,
      overallStatus: required === 0 ? 'UNPAID' : paymentStatusFor(required, paid),
    });
  }

  return result;
}

// Keeps a student's uniform entitlements in sync with their ACTIVE uniform payments:
// allocates new coverage, tops up partially covered items, and revokes coverage on reversals.
export async function refreshUniformEntitlements({ student, academicYear, term, payment = null }) {
  const academicYearId = academicYear?._id || academicYear;
  const paidAgg = await Payment.aggregate([
    { $match: { student: student._id, academicYear: academicYearId, term, feeType: 'UNIFORM', status: 'ACTIVE' } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const totalPaid = paidAgg[0]?.total || 0;

  const branch = student.branch?._id || student.branch || null;
  const branchMatch = branch ? { branch } : {};
  const existing = await UniformEntitlement.find({ ...branchMatch, student: student._id, academicYear: academicYearId, term }).sort({ createdAt: 1 });
  let covered = existing.reduce((sum, e) => sum + e.amountCovered, 0);

  // Revoke coverage from the most recent entitlements when payments are reversed/edited.
  while (covered > totalPaid && existing.length) {
    const last = existing[existing.length - 1];
    const excess = covered - totalPaid;
    if (last.amountCovered <= excess) {
      covered -= last.amountCovered;
      existing.pop();
      await last.deleteOne();
    } else {
      last.amountCovered -= excess;
      last.status = last.amountCovered >= last.price ? 'PAID' : 'PARTIAL';
      await last.save();
      covered -= excess;
    }
  }

  let remaining = totalPaid - covered;
  if (remaining <= 0) return [];

  const items = await UniformItem.find({ ...branchMatch, status: 'ACTIVE' }).sort({ createdAt: 1, _id: 1 });
  const byItem = new Map(existing.map((e) => [String(e.uniformItem), e]));
  const created = [];

  for (const item of items) {
    if (remaining <= 0) break;
    const current = byItem.get(String(item._id));

    if (current) {
      const topUp = Math.min(item.price - current.amountCovered, remaining);
      if (topUp <= 0) continue;
      current.amountCovered += topUp;
      current.status = current.amountCovered >= item.price ? 'PAID' : 'PARTIAL';
      if (payment) current.payment = payment._id;
      await current.save();
      remaining -= topUp;
      continue;
    }

    const amount = Math.min(item.price, remaining);
    if (amount <= 0) break;
    const doc = await UniformEntitlement.create({
      ...branchMatch,
      student: student._id,
      academicYear: academicYearId,
      term,
      uniformItem: item._id,
      name: item.name,
      price: item.price,
      amountCovered: amount,
      status: amount >= item.price ? 'PAID' : 'PARTIAL',
      payment: payment?._id || null,
    });
    created.push(doc);
    remaining -= amount;
  }

  return created;
}
