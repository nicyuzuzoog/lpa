import AuditLog from '../models/AuditLog.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { parsePagination } from '../utils/sequence.js';
import { branchFilter } from '../utils/branch.js';
import { escapeRegex } from '../utils/regex.js';

export const list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 30);
  const filter = branchFilter(req);
  if (req.query.module) filter.module = req.query.module;
  if (req.query.user) filter.user = req.query.user;
  if (req.query.action) filter.action = new RegExp(escapeRegex(req.query.action), 'i');
  if (req.query.recordId) filter.recordId = req.query.recordId;
  if (req.query.dateFrom || req.query.dateTo) {
    filter.createdAt = {};
    if (req.query.dateFrom) {
      const from = new Date(req.query.dateFrom);
      if (Number.isNaN(from.getTime())) throw new ApiError(400, 'Invalid start date');
      filter.createdAt.$gte = from;
    }
    if (req.query.dateTo) {
      const to = new Date(req.query.dateTo);
      if (Number.isNaN(to.getTime())) throw new ApiError(400, 'Invalid end date');
      to.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = to;
    }
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter).populate('user', 'fullName username role').sort('-createdAt').skip(skip).limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  res.json({ success: true, items, total, page, pages: Math.ceil(total / limit) });
});
