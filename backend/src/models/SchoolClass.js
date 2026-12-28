import mongoose from 'mongoose';

const schoolClassSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    name: { type: String, required: true, trim: true },
    level: { type: String, enum: ['NURSERY', 'PRIMARY'], default: 'PRIMARY' },
    order: { type: Number, default: 0 },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  },
  { timestamps: true }
);

schoolClassSchema.index({ branch: 1, name: 1 }, { unique: true });

export default mongoose.model('SchoolClass', schoolClassSchema);
