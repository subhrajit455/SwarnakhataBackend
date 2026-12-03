import bcrypt from 'bcryptjs';
import AuditLog from '../models/AuditLog.js';
import User from '../models/User.js';
import { SmsLog } from '../models/SystemLog.js';

export async function recordAudit({
  entityType,
  entityId,
  action,
  performedBy = 'Staff',
  approvedByOwner = false,
  oldValue = null,
  newValue = null,
  notes = '',
}) {
  return AuditLog.create({
    entityType,
    entityId: String(entityId),
    action,
    performedBy,
    approvedByOwner,
    oldValue,
    newValue,
    notes,
  });
}

export async function verifyOwnerPin(pin) {
  if (!pin) return false;
  const owners = await User.find({ role: 'OWNER', active: true });
  for (const owner of owners) {
    if (owner.ownerPinHash && (await bcrypt.compare(String(pin), owner.ownerPinHash))) {
      return owner;
    }
  }
  return pin === (process.env.OWNER_DEFAULT_PIN || '1234') ? { name: 'Owner (Default PIN)' } : false;
}

export async function triggerSmsAlert({
  mobile,
  eventType,
  language = 'bn',
  loanNumber = '',
  amount = 0,
  customerName = '',
}) {
  const templates = {
    NEW_PLEDGE: {
      en: `SwarnaKhata: Dear ${customerName}, Loan ${loanNumber} of Rs.${amount} is active. Keep your barcode receipt safe.`,
      bn: `স্বর্ণখাতা: প্রিয় ${customerName}, আপনার ঋণ ${loanNumber} (₹${amount}) চালু হয়েছে। রসিদ যত্নে রাখুন।`,
    },
    PART_PAYMENT: {
      en: `SwarnaKhata: Payment of Rs.${amount} received for Loan ${loanNumber}.`,
      bn: `স্বর্ণখাতা: ঋণ ${loanNumber}-এ ₹${amount} জমা হয়েছে।`,
    },
    ITEM_RELEASE: {
      en: `SwarnaKhata: Loan ${loanNumber} closed. Ornaments released to ${customerName}.`,
      bn: `স্বর্ণখাতা: ঋণ ${loanNumber} পরিশোধিত হয়েছে এবং গহনা ফেরত দেওয়া হয়েছে।`,
    },
    TENURE_REMINDER: {
      en: `SwarnaKhata Reminder: Loan ${loanNumber} tenure is nearing expiry. Please renew or settle.`,
      bn: `স্বর্ণখাতা অনুস্মারক: ঋণ ${loanNumber}-এর মেয়াদ শেষ হতে চলেছে। অনুগ্রহ করে নবায়ন বা পরিশোধ করুন।`,
    },
    OTP: {
      en: `SwarnaKhata KYC Verification OTP: ${amount}. Valid for 5 minutes.`,
      bn: `স্বর্ণখাতা কেওয়াইসি যাচাই ওটিপি: ${amount}। ৫ মিনিটের জন্য বৈধ।`,
    },
  };

  const msg = templates[eventType]?.[language] || templates[eventType]?.en || `Loan ${loanNumber} update`;
  return SmsLog.create({
    mobile,
    eventType,
    language,
    message: msg,
    status: 'SIMULATED',
    loanNumber,
  });
}
