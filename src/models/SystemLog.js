import mongoose from 'mongoose';

const smsLogSchema = new mongoose.Schema(
  {
    mobile: { type: String, required: true },
    eventType: {
      type: String,
      enum: ['NEW_PLEDGE', 'PART_PAYMENT', 'ITEM_RELEASE', 'TENURE_REMINDER', 'OTP'],
      required: true,
    },
    language: { type: String, enum: ['en', 'bn'], default: 'bn' },
    message: { type: String, required: true },
    status: { type: String, enum: ['SENT', 'QUEUED', 'SIMULATED'], default: 'SIMULATED' },
    loanNumber: { type: String, default: '' },
  },
  { timestamps: true }
);

const backupLogSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: ['GOOGLE_DRIVE', 'GCS', 'LOCAL_JSON'], default: 'GOOGLE_DRIVE' },
    status: { type: String, enum: ['SUCCESS', 'FAILED'], default: 'SUCCESS' },
    recordCounts: {
      customers: Number,
      loans: Number,
      ledgers: Number,
      ledgerEntries: Number,
      auditLogs: Number,
    },
    triggeredBy: { type: String, default: 'AUTO_DAILY' },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

export const SmsLog = mongoose.model('SmsLog', smsLogSchema);
export const BackupLog = mongoose.model('BackupLog', backupLogSchema);
