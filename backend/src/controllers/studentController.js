import mongoose from 'mongoose';
import Student from '../models/Student.js';
import Payment from '../models/Payment.js';
import AcademicYear from '../models/AcademicYear.js';
import SchoolClass from '../models/SchoolClass.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { parsePagination, nextSequence, pad } from '../utils/sequence.js';
import { recordAudit, diffObjects } from '../services/auditService.js';
import { notify } from '../services/notificationService.js';
import { batchFeeSummaries, getStudentFeeSummary, paymentStatusFor } from '../services/feeService.js';
import { branchFilter, withBranch } from '../utils/branch.js';
import { escapeRegex } from '../utils/regex.js';

// Accepts the per-student fee overrides (discounts) sent by the client:
// { MATERIALS: 20000, SCHOOL_FEES: null, ... }. Values are null (standard
// amount) or a number >= 0. Anything else is rejected.
function sanitizeFeeOverrides(input) {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(400, 'Fee overrides must be an object of amounts');
  }
  const out = {};
  for (const key of ['SCHOOL_FEES', 'MATERIALS', 'MEALS', 'UNIFORM', 'OTHER']) {
    const raw = input[key];
    if (raw === undefined) continue;
    if (raw === null || raw === '') {
      out[key] = null;
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) {
      throw new ApiError(400, `The discount amount for ${key.replace('_', ' ')} must be zero or more`);
    }
    out[key] = n;
  }
  return out;
}

export const listStudents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = branchFilter(req);

  if (req.query.search) {
    const rx = new RegExp(String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ firstName: rx }, { lastName: rx }, { studentId: rx }];
  }
  if (req.query.class) filter.class = req.query.class;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.term) {
    // Students are active for the whole academic year. Include year-wide students (no fixed term)
    // and also legacy students whose term matches.
    filter.$or = [{ term: req.query.term }, { term: '' }, { term: null }, { term: { $exists: false } }];
  }
  if (req.query.gender) filter.gender = req.query.gender;
  if (req.query.eatsAtSchool !== undefined && req.query.eatsAtSchool !== '') {
    filter.eatsAtSchool = req.query.eatsAtSchool === 'true';
  }

  const [items, total] = await Promise.all([
    Student.find(filter)
      .populate('class', 'name level')
      .populate('academicYear', 'name')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit),
    Student.countDocuments(filter),
  ]);

  res.json({ success: true, items, total, page, pages: Math.ceil(total / limit) });
});

export const getStudent = asyncHandler(async (req, res) => {
  // A non-ObjectId :id (e.g. an old client build calling /students/meals before
  // that route existed) must 404 cleanly instead of a Mongoose CastError.
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Student not found');
  const student = await Student.findOne(branchFilter(req, { _id: req.params.id }))
    .populate('class', 'name level')
    .populate('academicYear', 'name terms');
  if (!student) throw new ApiError(404, 'Student not found');

  const yearTerms = student.academicYear?.terms || [];
  const activeTerm = yearTerms.find((t) => t.status === 'ACTIVE')?.name || yearTerms[0]?.name || student.term || '';
  const term = req.query.term || activeTerm; // always follow selected/current active term
  const feeSummary = await getStudentFeeSummary(student, { term });
  const payments = await Payment.find(branchFilter(req, { student: student._id })).sort('-paymentDate').populate('recordedBy', 'fullName username');

  res.json({ success: true, item: student, feeSummary, payments, currentTerm: term });
});

export const createStudent = asyncHandler(async (req, res) => {
  const { firstName, lastName, gender, dateOfBirth, class: classId, academicYear, term, status, motherPhone, fatherPhone, photo, notes, studentId, eatsAtSchool, isNewcomer, newcomerCharge } = req.body;

  if (!firstName || !lastName || !gender || !classId || !academicYear) {
    throw new ApiError(400, 'First name, last name, gender, class, and academic year are required');
  }
  if (studentId !== undefined && typeof studentId !== 'string') throw new ApiError(400, 'Student ID must be text');

  if (!mongoose.isValidObjectId(classId) || !mongoose.isValidObjectId(academicYear)) {
    throw new ApiError(400, 'Select a valid class and academic year');
  }
  const [classDoc, yearDoc] = await Promise.all([
    SchoolClass.findOne(branchFilter(req, { _id: classId })),
    AcademicYear.findOne(branchFilter(req, { _id: academicYear })),
  ]);
  if (!classDoc) throw new ApiError(400, 'Selected class is not available in this branch');
  if (!yearDoc) throw new ApiError(400, 'Selected academic year is not available in this branch');
  if (term && !(yearDoc.terms || []).some((t) => t.name === term)) throw new ApiError(400, 'Selected term does not belong to this academic year');
  const resolvedTerm = term || yearDoc.terms?.find((t) => t.status === 'ACTIVE')?.name || yearDoc.terms?.[0]?.name || '';

  const feeOverrides = sanitizeFeeOverrides(req.body.feeOverrides);

  let id = studentId?.trim().toUpperCase();
  if (id) {
    const dup = await Student.findOne({ studentId: id });
    if (dup) throw new ApiError(409, 'This student ID already exists');
  } else {
    const year = new Date().getFullYear();
    id = `STU-${year}-${pad(await nextSequence('student'), 4)}`;
  }

  const doc = await Student.create(withBranch(req, {
    studentId: id,
    firstName,
    lastName,
    gender,
    dateOfBirth: dateOfBirth || null,
    class: classId,
    academicYear,
    term: resolvedTerm,
    status: status || 'ACTIVE',
    isNewcomer: !!isNewcomer,
    newcomerCharge: Math.max(0, Number(newcomerCharge) || 0),
    eatsAtSchool: !!eatsAtSchool,
    ...(feeOverrides ? { feeOverrides } : {}),
    motherPhone: motherPhone || '',
    fatherPhone: fatherPhone || '',
    photo: photo || '',
    notes: notes || '',
  }));

  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'CREATE',
    module: 'STUDENTS',
    recordId: doc._id,
    recordLabel: `${doc.studentId} - ${doc.firstName} ${doc.lastName}`,
    newValue: doc.toObject(),
  }));
  await notify(withBranch(req, {
    title: 'Student added',
    message: `${doc.firstName} ${doc.lastName} (${doc.studentId}) was enrolled`,
    type: 'STUDENT',
    relatedRecord: { module: 'students', id: String(doc._id) },
    createdBy: req.user._id,
  }));

  const populated = await doc.populate([
    { path: 'class', select: 'name level' },
    { path: 'academicYear', select: 'name' },
  ]);
  res.status(201).json({ success: true, item: populated });
});

// Students who eat at the school (school feeding programme).
// Each eater owes the feeding charge (default 40,000 RWF/term); any money the
// family pays is allocated to meals first, the rest goes to supplies/tuition.
export const listMealStudents = asyncHandler(async (req, res) => {
  const filter = branchFilter(req, { eatsAtSchool: true, status: 'ACTIVE' });
  if (req.query.class) {
    if (!mongoose.Types.ObjectId.isValid(req.query.class)) throw new ApiError(400, 'Invalid class filter');
    filter.class = req.query.class;
  }
  if (req.query.academicYear) {
    if (!mongoose.Types.ObjectId.isValid(req.query.academicYear)) throw new ApiError(400, 'Invalid academic year filter');
    filter.academicYear = req.query.academicYear;
  }
  if (req.query.term) {
    filter.$or = [{ term: req.query.term }, { term: '' }, { term: null }, { term: { $exists: false } }];
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
    filter.$or = [{ firstName: rx }, { lastName: rx }, { studentId: rx }];
  }

  const students = await Student.find(filter)
    .populate('class', 'name')
    .populate('academicYear', 'name')
    .sort({ firstName: 1, lastName: 1 })
    .limit(1000);

  const summaries = await batchFeeSummaries(students, { term: req.query.term || '' });

  let rows = students.map((s) => {
    const mealsRow = summaries.get(String(s._id))?.rows.find((r) => r.feeType === 'MEALS');
    const required = mealsRow?.required || 0;
    const paid = mealsRow?.paid || 0;
    const balance = required - paid;
    return {
      student: s,
      name: s.fullName || `${s.firstName} ${s.lastName}`.trim(),
      studentId: s.studentId,
      class: s.class?.name || '',
      academicYear: s.academicYear?.name || '',
      term: s.term || '',
      required,
      paid,
      balance,
      status: paymentStatusFor(required, paid),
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

export const updateStudent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Student not found');
  const doc = await Student.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Student not found');
  const before = doc.toObject();

  const allowed = ['firstName', 'lastName', 'gender', 'dateOfBirth', 'class', 'academicYear', 'term', 'status', 'isNewcomer', 'newcomerCharge', 'motherPhone', 'fatherPhone', 'photo', 'notes', 'eatsAtSchool', 'feeOverrides'];
  for (const key of allowed) {
    if (key === 'feeOverrides' || req.body[key] === undefined) continue;
    if (key === 'newcomerCharge') {
      doc[key] = Math.max(0, Number(req.body[key]) || 0);
      continue;
    }
    doc[key] = req.body[key] === '' && ['motherPhone', 'fatherPhone', 'photo', 'notes'].includes(key) ? '' : req.body[key];
  }

  if (['class', 'academicYear', 'term'].some((key) => req.body[key] !== undefined)) {
    const [classDoc, yearDoc] = await Promise.all([
      SchoolClass.findOne(branchFilter(req, { _id: doc.class })),
      AcademicYear.findOne(branchFilter(req, { _id: doc.academicYear })),
    ]);
    if (!classDoc) throw new ApiError(400, 'Selected class is not available in this branch');
    if (!yearDoc) throw new ApiError(400, 'Selected academic year is not available in this branch');
    if (doc.term && !(yearDoc.terms || []).some((t) => t.name === doc.term)) throw new ApiError(400, 'Selected term does not belong to this academic year');
    doc.term = doc.term || yearDoc.terms?.find((t) => t.status === 'ACTIVE')?.name || yearDoc.terms?.[0]?.name || '';
  }

  // Per-student discounts: merge so a single fee can be changed without
  // touching the others; an explicit null clears that discount.
  const feeOverrides = sanitizeFeeOverrides(req.body.feeOverrides);
  if (feeOverrides) {
    const current = doc.feeOverrides?.toObject?.() || doc.feeOverrides || {};
    doc.feeOverrides = {
      SCHOOL_FEES: feeOverrides.SCHOOL_FEES !== undefined ? feeOverrides.SCHOOL_FEES : current.SCHOOL_FEES ?? null,
      MATERIALS: feeOverrides.MATERIALS !== undefined ? feeOverrides.MATERIALS : current.MATERIALS ?? null,
      MEALS: feeOverrides.MEALS !== undefined ? feeOverrides.MEALS : current.MEALS ?? null,
      UNIFORM: feeOverrides.UNIFORM !== undefined ? feeOverrides.UNIFORM : current.UNIFORM ?? null,
      OTHER: feeOverrides.OTHER !== undefined ? feeOverrides.OTHER : current.OTHER ?? null,
    };
  }

  await doc.save();
  const changes = diffObjects(before, doc.toObject(), allowed);

  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'UPDATE',
    module: 'STUDENTS',
    recordId: doc._id,
    recordLabel: `${doc.studentId} - ${doc.firstName} ${doc.lastName}`,
    oldValue: changes ? Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.from])) : null,
    newValue: changes,
    reason: req.body.reason || '',
  }));

  if (changes) {
    await notify(withBranch(req, {
      title: 'Student updated',
      message: `${doc.firstName} ${doc.lastName} record was updated`,
      type: 'STUDENT',
      relatedRecord: { module: 'students', id: String(doc._id) },
      createdBy: req.user._id,
    }));
  }

  const populated = await doc.populate([
    { path: 'class', select: 'name level' },
    { path: 'academicYear', select: 'name' },
  ]);
  res.json({ success: true, item: populated, changes });
});
