import dotenv from 'dotenv';
import { connectDB } from '../config/db.js';
import { bootstrapDefaults } from './bootstrap.js';
import Customer from '../models/Customer.js';
import Loan from '../models/Loan.js';
import Ledger from '../models/Ledger.js';
import LedgerEntry from '../models/LedgerEntry.js';
import AuditLog from '../models/AuditLog.js';
import { SmsLog, BackupLog } from '../models/SystemLog.js';
import { gregorianToBengali } from './bengaliCalendar.js';

dotenv.config();

async function seed() {
  await connectDB();
  await bootstrapDefaults();

  const existingLoans = await Loan.countDocuments();
  if (existingLoans >= 4) {
    console.log(`Database already has ${existingLoans} loans. Skipping duplicate seed.`);
    process.exit(0);
  }

  const customers = await Customer.insertMany([
    {
      name: 'Subhashis Chatterjee',
      mobile: '9830145210',
      address: '14, Shyambazar Street, Kolkata',
      kycDocType: 'AADHAAR',
      kycDocNumber: '4821-9034-1120',
      otpVerified: true,
    },
    {
      name: 'Ananya Mondal',
      mobile: '9831298745',
      address: 'Barasat Station Road, North 24 Parganas',
      kycDocType: 'VOTER_ID',
      kycDocNumber: 'WB/19/112/448901',
      otpVerified: true,
    },
    {
      name: 'Tapas Kumar Saha',
      mobile: '9433011223',
      address: 'Chinsurah Ghat Road, Hooghly',
      kycDocType: 'AADHAAR',
      kycDocNumber: '7741-2209-6512',
      otpVerified: true,
    },
    {
      name: 'Mousumi Roy',
      mobile: '9874563210',
      address: 'Behala Chowrasta, Kolkata',
      kycDocType: 'PAN',
      kycDocNumber: 'AFZPR4821K',
      otpVerified: true,
    },
  ]);

  const d1 = new Date();
  d1.setMonth(d1.getMonth() - 2);
  const d2 = new Date();
  d2.setMonth(d2.getMonth() - 1);
  const d3 = new Date();
  d3.setDate(d3.getDate() - 12);
  const d4 = new Date();
  d4.setMonth(d4.getMonth() - 3);

  const loans = await Loan.insertMany([
    {
      loanNumber: 'GL-2026-00001',
      packetBarcode: 'SK202600001',
      customer: customers[0]._id,
      ornaments: [
        {
          type: 'Gold Bala (Bangle)',
          metalType: 'GOLD',
          quantity: 2,
          purity: '22K (916)',
          grossWeightGrams: 24.5,
          netWeightGrams: 24.2,
          weightSource: 'SCALE_USB',
        },
      ],
      principalAmount: 110000,
      remainingPrincipal: 110000,
      monthlyInterestRate: 2.0,
      pledgeDate: d1,
      pledgeBengaliDate: gregorianToBengali(d1),
      paidThroughMonthSerial: gregorianToBengali(d1).monthSerial - 1,
      custody: { locationType: 'SHOP_LOCKER', lockerNumber: 'L-02' },
      status: 'ACTIVE',
      createdBy: 'Shop Owner (Malik)',
    },
    {
      loanNumber: 'GL-2026-00002',
      packetBarcode: 'SK202600002',
      customer: customers[1]._id,
      ornaments: [
        {
          type: 'Gold Haar (Necklace)',
          metalType: 'GOLD',
          quantity: 1,
          purity: '22K (916)',
          grossWeightGrams: 32.0,
          netWeightGrams: 31.4,
          weightSource: 'SCALE_USB',
        },
      ],
      principalAmount: 145000,
      remainingPrincipal: 100000,
      monthlyInterestRate: 1.8,
      pledgeDate: d2,
      pledgeBengaliDate: gregorianToBengali(d2),
      paidThroughMonthSerial: gregorianToBengali(d2).monthSerial,
      custody: {
        locationType: 'MAHAJAN',
        mahajanName: 'Haradhan Jewellers (Bowbazar)',
        mahajanSlipNo: 'HJ-884',
      },
      status: 'PART_PAID',
      repayments: [
        {
          date: new Date(),
          bengaliDateStr: gregorianToBengali(new Date()).formattedEn,
          interestPaid: 2610,
          principalPaid: 45000,
          remainingPrincipalAfter: 100000,
          paidThroughMonthSerialAfter: gregorianToBengali(d2).monthSerial,
          notes: 'Mid-tenure part-payment',
          recordedBy: 'Counter Staff',
        },
      ],
      createdBy: 'Counter Staff',
    },
    {
      loanNumber: 'GL-2026-00003',
      packetBarcode: 'SK202600003',
      customer: customers[2]._id,
      ornaments: [
        {
          type: 'Silver Payel & Bati',
          metalType: 'SILVER',
          quantity: 3,
          purity: '925 Sterling',
          grossWeightGrams: 185.0,
          netWeightGrams: 185.0,
          weightSource: 'SCALE_USB',
        },
      ],
      principalAmount: 12000,
      remainingPrincipal: 12000,
      monthlyInterestRate: 2.5,
      pledgeDate: d3,
      pledgeBengaliDate: gregorianToBengali(d3),
      paidThroughMonthSerial: gregorianToBengali(d3).monthSerial - 1,
      custody: { locationType: 'SHOP_LOCKER', lockerNumber: 'L-05' },
      status: 'ACTIVE',
      createdBy: 'Counter Staff',
    },
    {
      loanNumber: 'GL-2026-00004',
      packetBarcode: 'SK202600004',
      customer: customers[3]._id,
      ornaments: [
        {
          type: 'Gold Ring (Angti)',
          metalType: 'GOLD',
          quantity: 1,
          purity: '22K (916)',
          grossWeightGrams: 6.8,
          netWeightGrams: 6.8,
          weightSource: 'SCALE_USB',
        },
      ],
      principalAmount: 28000,
      remainingPrincipal: 0,
      monthlyInterestRate: 2.0,
      pledgeDate: d4,
      pledgeBengaliDate: gregorianToBengali(d4),
      paidThroughMonthSerial: gregorianToBengali(new Date()).monthSerial,
      custody: { locationType: 'SHOP_LOCKER', lockerNumber: 'L-01' },
      status: 'REDEEMED',
      redemption: {
        redeemedAt: new Date(),
        totalInterestPaid: 1680,
        totalPrincipalPaid: 28000,
      },
      createdBy: 'Shop Owner (Malik)',
    },
  ]);

  const shopLedger = await Ledger.findOne({ code: 'SHOPKEEPERS' });
  const goldLedger = await Ledger.findOne({ code: 'GOLD' });
  const silverLedger = await Ledger.findOne({ code: 'SILVER' });
  const mahajanLedger = await Ledger.findOne({ code: 'MAHAJANI' });

  if (shopLedger && goldLedger && silverLedger && mahajanLedger) {
    await LedgerEntry.insertMany([
      {
        ledger: shopLedger._id,
        date: d1,
        type: 'CREDIT',
        amountOrWeight: 500000,
        description: 'Opening cash balance in shop tijori',
        verified: true,
        verifiedBy: 'Shop Owner (Malik)',
      },
      {
        ledger: shopLedger._id,
        date: d1,
        type: 'DEBIT',
        amountOrWeight: 110000,
        description: 'Loan disbursed: GL-2026-00001 (Subhashis Chatterjee)',
        referenceLoan: loans[0]._id,
        verified: true,
        verifiedBy: 'Shop Owner (Malik)',
      },
      {
        ledger: shopLedger._id,
        date: d2,
        type: 'DEBIT',
        amountOrWeight: 145000,
        description: 'Loan disbursed: GL-2026-00002 (Ananya Mondal)',
        referenceLoan: loans[1]._id,
      },
      {
        ledger: shopLedger._id,
        date: new Date(),
        type: 'CREDIT',
        amountOrWeight: 47610,
        description: 'Part-payment: GL-2026-00002 (Int ₹2,610 + Prin ₹45,000)',
        referenceLoan: loans[1]._id,
        verified: true,
      },
      {
        ledger: goldLedger._id,
        date: d1,
        type: 'CREDIT',
        amountOrWeight: 24.2,
        description: 'Gold Bala intake: GL-2026-00001',
        referenceLoan: loans[0]._id,
        verified: true,
      },
      {
        ledger: goldLedger._id,
        date: d2,
        type: 'CREDIT',
        amountOrWeight: 31.4,
        description: 'Gold Haar intake: GL-2026-00002',
        referenceLoan: loans[1]._id,
      },
      {
        ledger: silverLedger._id,
        date: d3,
        type: 'CREDIT',
        amountOrWeight: 185.0,
        description: 'Silver Payel & Bati intake: GL-2026-00003',
        referenceLoan: loans[2]._id,
      },
      {
        ledger: mahajanLedger._id,
        date: d2,
        type: 'CREDIT',
        amountOrWeight: 145000,
        description: 'Onward pledge to Haradhan Jewellers (Slip HJ-884) — GL-2026-00002',
        referenceLoan: loans[1]._id,
        verified: true,
      },
    ]);
  }

  await AuditLog.insertMany([
    {
      entityType: 'LOAN',
      entityId: String(loans[0]._id),
      action: 'CREATE',
      performedBy: 'Shop Owner (Malik)',
      newValue: { loanNumber: 'GL-2026-00001', principalAmount: 110000 },
    },
    {
      entityType: 'LOAN',
      entityId: String(loans[1]._id),
      action: 'PART_PAYMENT',
      performedBy: 'Counter Staff',
      newValue: { principalPaid: 45000, interestPaid: 2610 },
    },
  ]);

  await SmsLog.insertMany([
    {
      mobile: '9830145210',
      eventType: 'NEW_PLEDGE',
      language: 'bn',
      message: 'স্বর্ণখাতা: প্রিয় Subhashis Chatterjee, আপনার ঋণ GL-2026-00001 (₹110000) চালু হয়েছে।',
      status: 'SENT',
      loanNumber: 'GL-2026-00001',
    },
    {
      mobile: '9831298745',
      eventType: 'PART_PAYMENT',
      language: 'bn',
      message: 'স্বর্ণখাতা: ঋণ GL-2026-00002-এ ₹47610 জমা হয়েছে।',
      status: 'SENT',
      loanNumber: 'GL-2026-00002',
    },
  ]);

  await BackupLog.create({
    provider: 'GOOGLE_DRIVE',
    status: 'SUCCESS',
    recordCounts: { customers: 4, loans: 4, ledgers: 5, ledgerEntries: 8, auditLogs: 2 },
    triggeredBy: 'AUTO_DAILY',
    notes: 'Daily automated snapshot',
  });

  console.log('Seeded 4 customers, 4 loans, 8 ledger entries, audit logs, and SMS logs.');
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
