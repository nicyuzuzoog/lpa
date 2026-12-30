import mongoose from 'mongoose';

const transportEnrollmentSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    route: { type: String, required: true, trim: true },
    frequency: { type: String, enum: ['MONTHLY', 'TERM'], required: true },
    amountPerPeriod: { type: Number, required: true, min: 1 },
    startPeriod: { type: String, required: true, trim: true },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

transportEnrollmentSchema.index({ branch: 1, student: 1, academicYear: 1, status: 1 });

export default mongoose.model('TransportEnrollment', transportEnrollmentSchema);
