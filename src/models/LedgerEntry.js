import mongoose from 'mongoose';

const ledgerEntrySchema = new mongoose.Schema(
  {
    ledger: { type: mongoose.Schema.Types.ObjectId, ref: 'Ledger', required: true, index: true },
    date: { type: Date, required: true, default: Date.now, index: true },
    type: { type: String, enum: ['CREDIT', 'DEBIT'], required: true },
    amountOrWeight: { type: Number, required: true, min: 0 },
    description: { type: String, required: true, trim: true },
    referenceLoan: { type: mongoose.Schema.Types.ObjectId, ref: 'Loan', default: null },
    verified: { type: Boolean, default: false },
    verifiedBy: { type: String, default: '' },
    verifiedAt: { type: Date, default: null },
    createdBy: { type: String, default: 'Staff' },
  },
  { timestamps: true }
);

export default mongoose.model('LedgerEntry', ledgerEntrySchema);
