import mongoose from 'mongoose';
import Branch from '../models/Branch.js';
import ApiError from '../utils/ApiError.js';

export const GLOBAL_BRANCH_ROLES = ['SUPER_ADMIN', 'BIG_BOSS'];

export async function resolveBranch(req, _res, next) {
  try {
    if (!req.user) return next();

    const isGlobal = GLOBAL_BRANCH_ROLES.includes(req.user.role);
    const requested = req.headers['x-branch-id'] || req.query.branch || null;

    let branchId = null;
    if (isGlobal) {
      if (requested) {
        if (!mongoose.isValidObjectId(requested)) throw new ApiError(400, 'Invalid branch');
        branchId = requested;
      } else {
        const main = await Branch.findOne({ isMain: true, status: 'ACTIVE' }).select('_id').lean();
        branchId = main?._id || null;
      }
    } else {
      branchId = req.user.branch?._id || req.user.branch || null;
      if (requested && String(requested) !== String(branchId)) {
        throw new ApiError(403, 'You do not have access to this branch');
      }
    }

    if (branchId) {
      const branch = await Branch.findById(branchId).lean();
      if (!branch || branch.status !== 'ACTIVE') throw new ApiError(404, 'Branch not found');
      req.branch = branch;
      req.branchId = branch._id;
    } else {
      req.branch = null;
      req.branchId = null;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function branchFilter(req, extra = {}) {
  if (!req.branchId) return { ...extra };
  return { ...extra, branch: req.branchId };
}
