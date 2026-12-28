import Branch from '../models/Branch.js';
import asyncHandler from '../utils/asyncHandler.js';

export const listBranches = asyncHandler(async (req, res) => {
  const items = await Branch.find({ status: 'ACTIVE' }).sort({ isMain: -1, name: 1 });
  res.json({ success: true, items });
});
