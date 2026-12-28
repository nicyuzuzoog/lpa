import mongoose from 'mongoose';

const settingSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    key: { type: String, required: true, lowercase: true, trim: true },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

settingSchema.index({ branch: 1, key: 1 }, { unique: true });

settingSchema.statics.get = async function (key, fallback = null, branch = null) {
  const filter = { key, branch: branch || null };
  let doc = await this.findOne(filter);
  if (!doc && branch) doc = await this.findOne({ key, branch: null }); // fallback to global
  return doc ? doc.value : fallback;
};

settingSchema.statics.set = async function (key, value, branch = null) {
  const filter = { key, branch: branch || null };
  return this.findOneAndUpdate(filter, { $set: { value, branch: branch || null } }, { upsert: true, new: true });
};

export default mongoose.model('Setting', settingSchema);
