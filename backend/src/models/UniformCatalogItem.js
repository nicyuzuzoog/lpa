import mongoose from 'mongoose';

const uniformCatalogItemSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    name: { type: String, required: true, trim: true },
    gender: { type: String, enum: ['BOYS', 'GIRLS', 'UNISEX'], default: 'UNISEX' },
    size: { type: String, default: 'FREE', trim: true },
    price: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

uniformCatalogItemSchema.index({ branch: 1, status: 1, name: 1 });

export default mongoose.model('UniformCatalogItem', uniformCatalogItemSchema);
