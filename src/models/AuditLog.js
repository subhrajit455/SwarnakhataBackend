import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    entityType: {
      type: String,
      enum: ['CUSTOMER', 'LOAN', 'LEDGER', 'LEDGER_ENTRY', 'SYSTEM', 'BACKUP'],
      required: true,
    },
    entityId: { type: String, required: true },
    action: {
      type: String,
      enum: ['CREATE', 'UPDATE', 'DELETE', 'PIN_OVERRIDE', 'REDEEM', 'LOST_RECEIPT_REDEEM', 'PART_PAYMENT'],
      required: true,
    },
    performedBy: { type: String, required: true },
    approvedByOwner: { type: Boolean, default: false },
    oldValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
    notes: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now, immutable: true },
  },
  { versionKey: false }
);

export default mongoose.model('AuditLog', auditLogSchema);
