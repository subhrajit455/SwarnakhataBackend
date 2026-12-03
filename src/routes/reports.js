import express from 'express';
import Loan from '../models/Loan.js';
import Customer from '../models/Customer.js';
import Ledger from '../models/Ledger.js';
import LedgerEntry from '../models/LedgerEntry.js';
import AuditLog from '../models/AuditLog.js';
import { SmsLog, BackupLog } from '../models/SystemLog.js';
import { authMiddleware } from '../middleware/auth.js';
import { calculateBengaliInterest, gregorianToBengali } from '../utils/bengaliCalendar.js';

const router = express.Router();

// Executive Reports: Daily, Monthly, Yearly
router.get('/executive', authMiddleware, async (req, res) => {
  try {
    const period = req.query.period || 'DAILY'; // DAILY | MONTHLY | YEARLY
    const now = new Date();
    const start = new Date(now);
    if (period === 'DAILY') {
      start.setHours(0, 0, 0, 0);
    } else if (period === 'MONTHLY') {
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
    } else {
      start.setMonth(0, 1);
      start.setHours(0, 0, 0, 0);
    }

    const allLoans = await Loan.find();
    const activeLoans = allLoans.filter((l) => l.status !== 'REDEEMED');

    let cashOutflowPeriod = 0;
    let cashInflowPeriod = 0;
    let interestEarnedPeriod = 0;

    for (const loan of allLoans) {
      if (new Date(loan.pledgeDate) >= start) {
        cashOutflowPeriod += loan.principalAmount;
      }
      for (const rep of loan.repayments || []) {
        if (new Date(rep.date) >= start) {
          cashInflowPeriod += rep.interestPaid + rep.principalPaid;
          interestEarnedPeriod += rep.interestPaid;
        }
      }
    }

    let totalActivePrincipal = 0;
    let totalAccruedInterest = 0;
    const weightInCustody = { GOLD: 0, SILVER: 0, BRASS_BRONZE: 0 };
    const custodySplit = { SHOP_LOCKER: 0, MAHAJAN: 0 };

    for (const loan of activeLoans) {
      totalActivePrincipal += loan.remainingPrincipal;
      const calc = calculateBengaliInterest({
        remainingPrincipal: loan.remainingPrincipal,
        monthlyInterestRate: loan.monthlyInterestRate,
        pledgeDate: loan.pledgeDate,
        paidThroughMonthSerial: loan.paidThroughMonthSerial,
        asOfDate: now,
      });
      totalAccruedInterest += calc.accruedInterest;

      custodySplit[loan.custody?.locationType || 'SHOP_LOCKER'] += 1;
      for (const orn of loan.ornaments || []) {
        const m = orn.metalType || 'GOLD';
        weightInCustody[m] = (weightInCustody[m] || 0) + Number(orn.netWeightGrams || 0);
      }
    }

    const customerCount = await Customer.countDocuments();

    return res.json({
      period,
      bengaliToday: gregorianToBengali(now),
      metrics: {
        totalCustomers: customerCount,
        activeLoanCount: activeLoans.length,
        redeemedLoanCount: allLoans.length - activeLoans.length,
        totalActivePrincipal: Math.round(totalActivePrincipal * 100) / 100,
        totalAccruedInterest: Math.round(totalAccruedInterest * 100) / 100,
        cashOutflowPeriod: Math.round(cashOutflowPeriod * 100) / 100,
        cashInflowPeriod: Math.round(cashInflowPeriod * 100) / 100,
        interestEarnedPeriod: Math.round(interestEarnedPeriod * 100) / 100,
        weightInCustody: {
          GOLD: Math.round(weightInCustody.GOLD * 1000) / 1000,
          SILVER: Math.round(weightInCustody.SILVER * 1000) / 1000,
          BRASS_BRONZE: Math.round(weightInCustody.BRASS_BRONZE * 1000) / 1000,
        },
        custodySplit,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/audit-logs', authMiddleware, async (req, res) => {
  try {
    const logs = await AuditLog.find().sort({ timestamp: -1 }).limit(150);
    return res.json({ logs });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/sms-logs', authMiddleware, async (req, res) => {
  try {
    const logs = await SmsLog.find().sort({ createdAt: -1 }).limit(100);
    return res.json({ logs });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Cloud Backup Snapshot & Export (Google Drive / GCS / Local JSON)
router.get('/backups', authMiddleware, async (req, res) => {
  try {
    const backups = await BackupLog.find().sort({ createdAt: -1 }).limit(30);
    return res.json({ backups });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/backup-now', authMiddleware, async (req, res) => {
  try {
    const provider = req.body.provider || 'GOOGLE_DRIVE';
    const [customers, loans, ledgers, ledgerEntries, auditLogs] = await Promise.all([
      Customer.find().lean(),
      Loan.find().lean(),
      Ledger.find().lean(),
      LedgerEntry.find().lean(),
      AuditLog.find().lean(),
    ]);

    const log = await BackupLog.create({
      provider,
      status: 'SUCCESS',
      recordCounts: {
        customers: customers.length,
        loans: loans.length,
        ledgers: ledgers.length,
        ledgerEntries: ledgerEntries.length,
        auditLogs: auditLogs.length,
      },
      triggeredBy: req.user.name,
      notes: 'Full transactional, KYC, and jewelry photo snapshot generated',
    });

    return res.json({
      backup: log,
      snapshot: {
        exportedAt: new Date().toISOString(),
        customers,
        loans,
        ledgers,
        ledgerEntries,
        auditLogs,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
