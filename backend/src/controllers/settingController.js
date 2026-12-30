import Setting from '../models/Setting.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { recordAudit } from '../services/auditService.js';
import { withBranch } from '../utils/branch.js';

const ALLOWED_KEYS = [
  'school_name',
  'school_logo',
  'school_address',
  'school_phone',
  'school_email',
  'currency',
  'receipt_prefix',
  'academic_year_label',
];

function readSettings(req) {
  const filter = { key: { $in: ALLOWED_KEYS } };
  if (req.branchId) filter.branch = { $in: [req.branchId, null] };
  else filter.branch = null;
  return Setting.find(filter).then((docs) => {
    const settings = {};
    for (const doc of docs) {
      if (doc.branch && String(doc.branch) === String(req.branchId)) settings[doc.key] = doc.value;
      else if (!(doc.key in settings)) settings[doc.key] = doc.value;
    }
    for (const key of ALLOWED_KEYS) if (!(key in settings)) settings[key] = '';
    if (!settings.currency) settings.currency = 'RWF';
    return settings;
  });
}

export const getSettings = asyncHandler(async (req, res) => {
  const settings = await readSettings(req);
  res.json({ success: true, settings });
});

export const getBranding = asyncHandler(async (req, res) => {
  const settings = await readSettings(req);
  res.json({ success: true, settings });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const changes = {};
  for (const key of ALLOWED_KEYS) {
    if (body[key] !== undefined) {
      const before = await Setting.get(key, '', req.branchId);
      if (String(before) !== String(body[key])) changes[key] = { from: before, to: body[key] };
      await Setting.set(key, body[key], req.branchId);
    }
  }
  if (!Object.keys(changes).length) throw new ApiError(400, 'No settings were provided to update');

  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'UPDATE',
    module: 'SETTINGS',
    recordLabel: Object.keys(changes).join(', '),
    oldValue: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.from])),
    newValue: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.to])),
  }));

  const settings = await readSettings(req);
  res.json({ success: true, settings });
});
