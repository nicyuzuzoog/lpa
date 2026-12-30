import mongoose from 'mongoose';

export const FEE_TYPES = ['SCHOOL_FEES', 'MATERIALS', 'UNIFORM', 'MEALS', 'TRIP', 'OTHER'];

const feeStructureSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    term: { type: String, required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', required: true },
    feeType: { type: String, enum: FEE_TYPES, required: true },
    requiredAmount: { type: Number, required: true, min: 0 },
    activateAfterFirstPayment: { type: Boolean, default: false },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  },
  { timestamps: true }
);

feeStructureSchema.index({ branch: 1, academicYear: 1, term: 1, class: 1, feeType: 1 }, { unique: true });

export default mongoose.model('FeeStructure', feeStructureSchema);
