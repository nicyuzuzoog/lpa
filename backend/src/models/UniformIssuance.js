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
        catalogItem: { type: mongoose.Schema.Types.ObjectId, ref: 'UniformCatalogItem', default: null },
        name: { type: String, required: true, trim: true },
        size: { type: String, default: '' },
        gender: { type: String, default: '' },
        quantity: { type: Number, default: 1, min: 1 },
        unitPrice: { type: Number, default: 0, min: 0 },
        amount: { type: Number, default: 0 },
      },
    ],
    status: { type: String, enum: ['DRAFT', 'ISSUED', 'RETURNED', 'PARTIALLY_RETURNED'], default: 'ISSUED' },
    notes: { type: String, default: '' },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    attachments: [{
      cloudinaryPublicId: { type: String, required: true },
      url: { type: String, required: true },
      resourceType: { type: String, enum: ['image', 'raw'], required: true },
      format: { type: String, enum: ['png', 'pdf'], required: true },
      originalName: { type: String, required: true },
      bytes: { type: Number, default: 0 },
      uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      uploadedAt: { type: Date, default: Date.now },
    }],
  },
  { timestamps: true }
);

uniformIssuanceSchema.index({ student: 1, academicYear: 1, term: 1 });

export default mongoose.model('UniformIssuance', uniformIssuanceSchema);
