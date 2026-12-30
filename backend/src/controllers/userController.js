import mongoose from 'mongoose';
import User, { ROLES } from '../models/User.js';
import Branch from '../models/Branch.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { parsePagination } from '../utils/sequence.js';
import { recordAudit, diffObjects } from '../services/auditService.js';
import { notify } from '../services/notificationService.js';
import { branchFilter, withBranch } from '../utils/branch.js';
import { escapeRegex } from '../utils/regex.js';

function userFilter(req, extra = {}) {
  const filter = branchFilter(req, extra);
  const isGlobal = ['SUPER_ADMIN', 'BIG_BOSS'].includes(req.user.role);
  if (isGlobal && req.branchId) {
    delete filter.branch;
    filter.$or = [{ branch: req.branchId }, { branch: null }];
  }
  return filter;
}

function normalizedEmail(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new ApiError(400, 'Enter a valid email address');
  const email = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'Enter a valid email address');
  return email;
}

export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = userFilter(req);
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
    filter.$and = [...(filter.$and || []), { $or: [{ fullName: rx }, { username: rx }, { email: rx }] }];
  }
  if (req.query.role) filter.role = req.query.role;
  if (req.query.status) filter.status = req.query.status;

  // Global admins (SUPER_ADMIN/BIG_BOSS) can see global accounts too
  const [items, total] = await Promise.all([
    User.find(filter).sort('-createdAt').skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ success: true, items: items.map((u) => u.toSafeJSON()), total, page, pages: Math.ceil(total / limit) });
});

export const createUser = asyncHandler(async (req, res) => {
  const { fullName, username, password, role, email, branch } = req.body;
  if (typeof fullName !== 'string' || typeof username !== 'string' || typeof password !== 'string' || !fullName.trim() || !username.trim() || !password) {
    throw new ApiError(400, 'Full name, username and password are required');
  }
  if (password.length < 6) throw new ApiError(400, 'Password must be at least 6 characters');
  if (!ROLES.includes(role)) throw new ApiError(400, 'Invalid role');
  if (['SUPER_ADMIN', 'BIG_BOSS'].includes(role) && req.user.role !== 'SUPER_ADMIN') {
    throw new ApiError(403, 'Only the Super Admin can create a global administrator account');
  }

  const normalizedUsername = username.toLowerCase().trim();
  const normalized = normalizedEmail(email);
  const exists = await User.findOne({ username: normalizedUsername });
  if (exists) throw new ApiError(409, 'This username is already taken');
  if (normalized && await User.exists({ email: normalized })) throw new ApiError(409, 'This email is already assigned to another user');

  const isGlobalRole = ['SUPER_ADMIN', 'BIG_BOSS'].includes(role);
  const isGlobalActor = ['SUPER_ADMIN', 'BIG_BOSS'].includes(req.user.role);
  const assignedBranch = isGlobalRole ? null : (isGlobalActor ? (branch || req.branchId || null) : req.branchId || null);
  if (assignedBranch && (!mongoose.isValidObjectId(assignedBranch) || !(await Branch.exists({ _id: assignedBranch, status: 'ACTIVE' })))) {
    throw new ApiError(400, 'Select an active branch');
  }

  const user = await User.create({
    fullName,
    username: normalizedUsername,
    password,
    role,
    email: normalized,
    branch: assignedBranch,
  });

  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'CREATE',
    module: 'USERS',
    recordId: user._id,
    recordLabel: user.username,
    newValue: { fullName, username: normalizedUsername, role, branch: assignedBranch },
  }));
  await notify(withBranch(req, {
    title: 'New user created',
    message: `${user.fullName} was created as ${user.role}`,
    type: 'USER',
    relatedRecord: { module: 'users', id: String(user._id) },
    createdBy: req.user._id,
    audienceRoles: ['SUPER_ADMIN'],
  }));

  res.status(201).json({ success: true, user: user.toSafeJSON() });
});

export const updateUser = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'User not found');
  const user = await User.findOne(userFilter(req, { _id: req.params.id }));
  if (!user) throw new ApiError(404, 'User not found');

  const { fullName, username, email, role, status, password, branch } = req.body;
  const before = user.toObject();

  if (username !== undefined) {
    if (typeof username !== 'string' || !username.trim()) throw new ApiError(400, 'Username is required');
    const normalizedUsername = username.trim().toLowerCase();
    const duplicateUsername = await User.exists({ username: normalizedUsername, _id: { $ne: user._id } });
    if (duplicateUsername) throw new ApiError(409, 'This username is already taken');
    user.username = normalizedUsername;
  }

  if (role && !ROLES.includes(role)) throw new ApiError(400, 'Invalid role');
  if (role && role !== user.role && user.role === 'SUPER_ADMIN' && req.user._id.equals(user._id)) {
    throw new ApiError(400, 'You cannot change your own role');
  }
  if (fullName) user.fullName = fullName;
  if (email !== undefined) {
    const normalized = normalizedEmail(email);
    if (normalized && await User.exists({ email: normalized, _id: { $ne: user._id } })) {
      throw new ApiError(409, 'This email is already assigned to another user');
    }
    user.email = normalized;
  }
  if (role) user.role = role;

  const effectiveRole = role || user.role;
  const isGlobalRole = ['SUPER_ADMIN', 'BIG_BOSS'].includes(effectiveRole);
  if (branch !== undefined || role) {
    user.branch = isGlobalRole ? null : (branch || user.branch || req.branchId || null);
  }
  if (user.branch && !(await Branch.exists({ _id: user.branch, status: 'ACTIVE' }))) {
    throw new ApiError(400, 'Select an active branch');
  }

  if (status) {
    if (!['ACTIVE', 'DISABLED'].includes(status)) throw new ApiError(400, 'Invalid status');
    if (status === 'DISABLED' && req.user._id.equals(user._id)) throw new ApiError(400, 'You cannot disable your own account');
    user.status = status;
  }
  if (password) {
    if (typeof password !== 'string' || password.length < 6) throw new ApiError(400, 'Password must be at least 6 characters');
    user.password = password;
  }

  await user.save();
  const changes = diffObjects(before, user.toObject(), ['fullName', 'username', 'email', 'role', 'status', 'branch']);

  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'UPDATE',
    module: 'USERS',
    recordId: user._id,
    recordLabel: user.username,
    oldValue: changes ? Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.from])) : null,
    newValue: changes,
  }));
  if (changes) {
    await notify(withBranch(req, {
      title: 'User updated',
      message: `${user.fullName}'s account was updated (${Object.keys(changes).join(', ')})`,
      type: 'USER',
      relatedRecord: { module: 'users', id: String(user._id) },
      createdBy: req.user._id,
      audienceRoles: ['SUPER_ADMIN'],
    }));
  }

  res.json({ success: true, user: user.toSafeJSON() });
});

export const deleteUser = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'User not found');
  const user = await User.findOne(userFilter(req, { _id: req.params.id }));
  if (!user) throw new ApiError(404, 'User not found');

  if (req.user._id.equals(user._id)) throw new ApiError(400, 'You cannot delete your own account');
  if (user.role === 'SUPER_ADMIN') {
    const otherAdmins = await User.countDocuments({
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      _id: { $ne: user._id },
    });
    if (otherAdmins === 0) throw new ApiError(400, 'The last active Super Admin account cannot be deleted');
  }

  const snapshot = { fullName: user.fullName, username: user.username, role: user.role, status: user.status };

  await user.deleteOne();

  await recordAudit(withBranch(req, {
    user: req.user,
    action: 'DELETE',
    module: 'USERS',
    recordId: user._id,
    recordLabel: user.username,
    oldValue: snapshot,
  }));
  await notify(withBranch(req, {
    title: 'User deleted',
    message: `${user.fullName} (@${user.username}) was deleted by ${req.user.fullName}`,
    type: 'USER',
    createdBy: req.user._id,
    audienceRoles: ['SUPER_ADMIN'],
  }));

  res.json({ success: true, message: `${user.fullName} was deleted` });
});
