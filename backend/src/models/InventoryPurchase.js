import mongoose from 'mongoose';

const inventoryPurchaseSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    supplier: { type: String, required: true, trim: true, maxlength: 180 },
    purchaseDate: { type: Date, required: true, default: Date.now },
    items: [{
      name: { type: String, required: true, trim: true, maxlength: 180 },
      description: { type: String, default: '', trim: true, maxlength: 300 },
      quantity: { type: Number, required: true, min: 1 },
      unitPrice: { type: Number, required: true, min: 1 },
      amount: { type: Number, required: true, min: 1 },
    }],
    totalAmount: { type: Number, required: true, min: 1 },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
    status: { type: String, enum: ['DRAFT', 'PAID'], default: 'DRAFT', index: true },
    paidAmount: { type: Number, default: 0, min: 0 },
    paymentMethod: { type: String, enum: ['CASH', 'BANK', 'MOMO', 'CHEQUE', 'OTHER', ''], default: '' },
    paymentReference: { type: String, default: '', trim: true, maxlength: 120 },
    paidAt: { type: Date, default: null },
    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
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

inventoryPurchaseSchema.index({ branch: 1, purchaseDate: -1, status: 1 });

export default mongoose.model('InventoryPurchase', inventoryPurchaseSchema);
