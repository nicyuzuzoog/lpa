export function branchFilter(req, extra = {}) {
  const f = { ...extra };
  if (req.branchId) f.branch = req.branchId;
  return f;
}

export function withBranch(req, data = {}) {
  if (req.branchId) return { ...data, branch: req.branchId };
  return { ...data };
}
