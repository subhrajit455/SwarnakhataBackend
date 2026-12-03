import mongoose from 'mongoose';

const ledgerSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    nameEn: { type: String, required: true, trim: true },
    nameBn: { type: String, required: true, trim: true },
    unit: { type: String, enum: ['INR', 'GRAMS'], default: 'INR' },
    isCore: { type: Boolean, default: false },
    description: { type: String, default: '' },
  },
  { timestamps: true }
);

export default mongoose.model('Ledger', ledgerSchema);
