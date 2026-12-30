import AcademicYear from '../models/AcademicYear.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { recordAudit } from '../services/auditService.js';
import { branchFilter, withBranch } from '../utils/branch.js';

function parseDate(value, label) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, `${label} is invalid`);
  return d;
}

function assertDateRange(start, end, label = 'Date range') {
  if (start && end && end < start) throw new ApiError(400, `${label}: end date must be on or after start date`);
}

function normalizeTermStatus(term) {
  const end = term.endDate ? new Date(term.endDate) : null;
  if (end && !Number.isNaN(end.getTime())) {
    end.setHours(23, 59, 59, 999);
    if (end < new Date()) return 'CLOSED';
  }
  return 'ACTIVE';
}

function normalizeTerms(terms = [], yearStart, yearEnd) {
  return terms.map((t) => {
    const name = String(t?.name || '').trim();
    if (!name) throw new ApiError(400, 'Term name is required');
    const startDate = parseDate(t.startDate, `Start date for ${name}`);
    const endDate = parseDate(t.endDate, `End date for ${name}`);
    if (!startDate) throw new ApiError(400, `Start date is required for ${name}`);
    if (!endDate) throw new ApiError(400, `End date is required for ${name}`);
    assertDateRange(startDate, endDate, name);
    if (yearStart && startDate < yearStart) throw new ApiError(400, `${name} cannot start before the academic year starts`);
    if (yearEnd && endDate > yearEnd) throw new ApiError(400, `${name} cannot end after the academic year ends`);
    return {
      ...(t._id ? { _id: t._id } : {}),
      name,
      startDate,
      endDate,
      status: normalizeTermStatus({ startDate, endDate }),
    };
  });
}

function assertNoOverlaps(terms) {
  const sorted = [...terms].sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (new Date(cur.startDate) <= new Date(prev.endDate)) {
      throw new ApiError(400, `Term dates overlap: ${prev.name} and ${cur.name}`);
    }
  }
}

export const listYears = asyncHandler(async (req, res) => {
  const items = await AcademicYear.find(branchFilter(req)).sort({ startDate: -1, name: -1 });
  // keep statuses in sync with dates
  let changed = false;
  for (const doc of items) {
    let docChanged = false;
    for (const term of doc.terms || []) {
      const next = normalizeTermStatus(term);
      if (term.status !== next) { term.status = next; docChanged = true; }
    }
    if (docChanged) { await doc.save(); changed = true; }
  }
  res.json({ success: true, items, normalized: changed });
});

export const createYear = asyncHandler(async (req, res) => {
  const { name, startDate, endDate, isActive, terms } = req.body;
  if (!name?.trim()) throw new ApiError(400, 'Academic year name is required');
  const exists = await AcademicYear.findOne(branchFilter(req, { name: name.trim() }));
  if (exists) throw new ApiError(409, 'This academic year already exists');

  const yStart = parseDate(startDate, 'Academic year start date');
  const yEnd = parseDate(endDate, 'Academic year end date');
  if (!yStart) throw new ApiError(400, 'Academic year start date is required');
  if (!yEnd) throw new ApiError(400, 'Academic year end date is required');
  assertDateRange(yStart, yEnd, 'Academic year');

  const incomingTerms = terms?.length ? terms : [{ name: 'Term 1' }, { name: 'Term 2' }, { name: 'Term 3' }];
  // default terms without dates are allowed only if no custom terms were passed; but we require dates for clarity
  const hasDates = incomingTerms.some((t) => t.startDate || t.endDate);
  let normalizedTerms;
  if (hasDates || terms?.length) {
    normalizedTerms = normalizeTerms(incomingTerms, yStart, yEnd);
    assertNoOverlaps(normalizedTerms);
  } else {
    // keep legacy defaults but with no dates
    normalizedTerms = incomingTerms.map((t) => ({ name: String(t.name).trim(), status: 'ACTIVE' }));
  }

  const doc = await AcademicYear.create(withBranch(req, {
    name: name.trim(),
    startDate: yStart,
    endDate: yEnd,
    isActive: !!isActive,
    terms: normalizedTerms,
  }));

  if (doc.isActive) await AcademicYear.updateMany(branchFilter(req, { _id: { $ne: doc._id } }), { isActive: false });

  await recordAudit(withBranch(req, { user: req.user, action: 'CREATE', module: 'ACADEMIC_YEARS', recordId: doc._id, recordLabel: doc.name, newValue: doc.toObject() }));
  res.status(201).json({ success: true, item: doc });
});

export const updateYear = asyncHandler(async (req, res) => {
  const doc = await AcademicYear.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Academic year not found');
  const before = doc.toObject();

  const { name, startDate, endDate, isActive, terms } = req.body;
  if (name !== undefined) {
    if (!String(name).trim()) throw new ApiError(400, 'Academic year name is required');
    doc.name = String(name).trim();
  }
  if (startDate !== undefined) doc.startDate = parseDate(startDate, 'Academic year start date');
  if (endDate !== undefined) doc.endDate = parseDate(endDate, 'Academic year end date');
  if (!doc.startDate) throw new ApiError(400, 'Academic year start date is required');
  if (!doc.endDate) throw new ApiError(400, 'Academic year end date is required');
  assertDateRange(doc.startDate, doc.endDate, 'Academic year');

  if (terms !== undefined) {
    // when replacing full terms list, require valid dates
    const normalizedTerms = normalizeTerms(terms, doc.startDate, doc.endDate);
    assertNoOverlaps(normalizedTerms);
    doc.terms = normalizedTerms;
  } else {
    // keep legacy terms that may not have dates yet; just normalize status where dates exist
    doc.terms = doc.terms.map((t) => {
      const obj = t.toObject ? t.toObject() : t;
      const start = obj.startDate ? new Date(obj.startDate) : null;
      const end = obj.endDate ? new Date(obj.endDate) : null;
      if (start && end) {
        assertDateRange(start, end, obj.name || 'Term');
        if (doc.startDate && start < new Date(doc.startDate)) throw new ApiError(400, `${obj.name} cannot start before the academic year starts`);
        if (doc.endDate && end > new Date(doc.endDate)) throw new ApiError(400, `${obj.name} cannot end after the academic year ends`);
      }
      return { ...obj, status: (start || end) ? normalizeTermStatus({ startDate: start, endDate: end }) : (obj.status || 'ACTIVE') };
    });
    const dated = doc.terms.filter((t) => t.startDate && t.endDate);
    if (dated.length > 1) assertNoOverlaps(dated);
  }

  if (isActive !== undefined) doc.isActive = !!isActive;
  if (doc.isActive) await AcademicYear.updateMany(branchFilter(req, { _id: { $ne: doc._id } }), { isActive: false });

  await doc.save();
  await recordAudit(withBranch(req, { user: req.user, action: 'UPDATE', module: 'ACADEMIC_YEARS', recordId: doc._id, recordLabel: doc.name, oldValue: before, newValue: doc.toObject() }));
  res.json({ success: true, item: doc });
});

export const addTerm = asyncHandler(async (req, res) => {
  const doc = await AcademicYear.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Academic year not found');
  const { name, startDate, endDate } = req.body;
  const termName = String(name || '').trim();
  if (!termName) throw new ApiError(400, 'Term name is required');
  if (doc.terms.some((t) => t.name.toLowerCase() === termName.toLowerCase())) throw new ApiError(409, 'This term already exists');

  const start = parseDate(startDate, 'Term start date');
  const end = parseDate(endDate, 'Term end date');
  if (!start) throw new ApiError(400, 'Term start date is required');
  if (!end) throw new ApiError(400, 'Term end date is required');
  assertDateRange(start, end, termName);
  if (doc.startDate && start < new Date(doc.startDate)) throw new ApiError(400, `${termName} cannot start before the academic year starts`);
  if (doc.endDate && end > new Date(doc.endDate)) throw new ApiError(400, `${termName} cannot end after the academic year ends`);

  const candidate = { name: termName, startDate: start, endDate: end, status: normalizeTermStatus({ endDate: end }) };
  const nextTerms = [...doc.terms.map((t) => t.toObject()), candidate];
  assertNoOverlaps(nextTerms.map((t) => ({ ...t, startDate: t.startDate, endDate: t.endDate })));

  doc.terms.push(candidate);
  await doc.save();
  await recordAudit(withBranch(req, { user: req.user, action: 'ADD_TERM', module: 'ACADEMIC_YEARS', recordId: doc._id, recordLabel: `${doc.name} / ${termName}` }));
  res.status(201).json({ success: true, item: doc });
});

export const updateTerm = asyncHandler(async (req, res) => {
  const doc = await AcademicYear.findOne(branchFilter(req, { _id: req.params.id }));
  if (!doc) throw new ApiError(404, 'Academic year not found');
  const term = doc.terms.id(req.params.termId);
  if (!term) throw new ApiError(404, 'Term not found');

  const before = term.toObject();
  const { name, startDate, endDate, status } = req.body;
  if (name !== undefined) {
    const n = String(name).trim();
    if (!n) throw new ApiError(400, 'Term name is required');
    const dup = doc.terms.find((t) => String(t._id) !== String(term._id) && t.name.toLowerCase() === n.toLowerCase());
    if (dup) throw new ApiError(409, 'This term already exists');
    term.name = n;
  }
  if (startDate !== undefined) term.startDate = parseDate(startDate, 'Term start date');
  if (endDate !== undefined) term.endDate = parseDate(endDate, 'Term end date');
  if (!term.startDate) throw new ApiError(400, 'Term start date is required');
  if (!term.endDate) throw new ApiError(400, 'Term end date is required');
  assertDateRange(term.startDate, term.endDate, term.name);
  if (doc.startDate && new Date(term.startDate) < new Date(doc.startDate)) throw new ApiError(400, `${term.name} cannot start before the academic year starts`);
  if (doc.endDate && new Date(term.endDate) > new Date(doc.endDate)) throw new ApiError(400, `${term.name} cannot end after the academic year ends`);

  // auto status from dates; allow explicit CLOSED
  term.status = status === 'CLOSED' ? 'CLOSED' : normalizeTermStatus(term);

  const nextTerms = doc.terms.map((t) => t.toObject());
  assertNoOverlaps(nextTerms);

  await doc.save();
  await recordAudit(withBranch(req, { user: req.user, action: 'UPDATE_TERM', module: 'ACADEMIC_YEARS', recordId: doc._id, recordLabel: `${doc.name} / ${term.name}`, oldValue: before, newValue: term.toObject() }));
  res.json({ success: true, item: doc });
});

