import mongoose from 'mongoose';

const uniformIssuanceSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    term: { type: String, required: true },
    items: [
      {
        // Optional catalog reference. Supplier receipts may contain manually
        // entered lines and must not depend on school stock records.
        uniformItem: { type: mongoose.Schema.Types.ObjectId, ref: 'UniformItem', default: null },
        name: { type: String, required: true, trim: true },
        size: { type: String, default: '' },
        gender: { type: String, default: '' },
        quantity: { type: Number, default: 1, min: 1 },
        unitPrice: { type: Number, default: 0, min: 0 },
        amount: { type: Number, default: 0 },
      },
    ],
    status: { type: String, enum: ['ISSUED', 'RETURNED', 'PARTIALLY_RETURNED'], default: 'ISSUED' },
    notes: { type: String, default: '' },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

uniformIssuanceSchema.index({ student: 1, academicYear: 1, term: 1 });

export default mongoose.model('UniformIssuance', uniformIssuanceSchema);
