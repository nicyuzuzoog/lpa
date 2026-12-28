import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import config from '../config/index.js';
import User from '../models/User.js';
import Branch from '../models/Branch.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';

const GLOBAL_BRANCH_ROLES = ['SUPER_ADMIN', 'BIG_BOSS'];

export const requireAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Authentication required');

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new ApiError(401, 'Session expired or invalid token');
  }

  const user = await User.findById(payload.sub);
  if (!user) throw new ApiError(401, 'User no longer exists');
  if (user.status !== 'ACTIVE') throw new ApiError(403, 'This account has been disabled');

  req.user = user;

  // Branch context (keeps GISOZI/RULINDO data separated)
  const isGlobal = GLOBAL_BRANCH_ROLES.includes(user.role);
  const requested = req.headers['x-branch-id'] || req.query.branch || null;
  let branchId = null;

  if (isGlobal) {
    if (requested) {
      if (!mongoose.isValidObjectId(requested)) throw new ApiError(400, 'Invalid branch');
      branchId = requested;
    } else {
      const main = await Branch.findOne({ isMain: true, status: 'ACTIVE' }).select('_id').lean();
      branchId = main?._id || (await Branch.findOne({ status: 'ACTIVE' }).sort({ isMain: -1, name: 1 }).select('_id').lean())?._id || null;
    }
  } else {
    branchId = user.branch?._id || user.branch || null;
    if (requested && branchId && String(requested) !== String(branchId)) {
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
});
