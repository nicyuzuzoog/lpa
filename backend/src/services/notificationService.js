import Notification from '../models/Notification.js';
import User from '../models/User.js';

export async function notify({ branch = null, title, message, type = 'SYSTEM', relatedRecord = null, createdBy = null, audienceRoles = null }) {
  try {
    const filter = { status: 'ACTIVE' };
    if (audienceRoles?.length) {
      filter.role = { $in: audienceRoles };
    }
    if (branch) filter.$or = [{ branch }, { branch: null }];
    const users = await User.find(filter).select('_id');
    return await Notification.create({
      branch: branch || null,
      title,
      message,
      type,
      relatedRecord: relatedRecord || { module: '', id: '' },
      audience: users.map((u) => u._id),
      createdBy,
    });
  } catch (err) {
    console.error('[notification] failed to create:', err.message);
    return null;
  }
}

export async function markRead(notificationId, userId) {
  return Notification.findByIdAndUpdate(notificationId, { $addToSet: { readBy: userId } }, { new: true });
}
