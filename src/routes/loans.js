import express from 'express';
import Loan from '../models/Loan.js';
import Customer from '../models/Customer.js';
import Ledger from '../models/Ledger.js';
import LedgerEntry from '../models/LedgerEntry.js';
import { authMiddleware } from '../middleware/auth.js';
import {
  gregorianToBengali,
  calculateBengaliInterest,
  getNextPaidThroughSerial,
} from '../utils/bengaliCalendar.js';
import { recordAudit, triggerSmsAlert, verifyOwnerPin } from '../utils/helpers.js';

const router = express.Router();

async function postLedgerByCode(code, { type, amountOrWeight, description, referenceLoan, createdBy }) {
  if (!amountOrWeight || amountOrWeight <= 0) return null;
  const ledger = await Ledger.findOne({ code });
  if (!ledger) return null;
  return LedgerEntry.create({
    ledger: ledger._id,
    date: new Date(),
    type,
    amountOrWeight,
    description,
    referenceLoan,
    createdBy,
  });
}

function attachLiveInterest(loanDoc, asOfDate = new Date()) {
  const loan = loanDoc.toObject ? loanDoc.toObject() : loanDoc;
  if (loan.status === 'REDEEMED') {
    loan.liveInterest = {
      billableMonths: 0,
      inGracePeriod: false,
      monthlyInterestAmount: 0,
      accruedInterest: 0,
      totalPayable: 0,
      evalBengaliDate: gregorianToBengali(asOfDate),
    };
  } else {
    loan.liveInterest = calculateBengaliInterest({
      remainingPrincipal: loan.remainingPrincipal,
      monthlyInterestRate: loan.monthlyInterestRate,
      pledgeDate: loan.pledgeDate,
      paidThroughMonthSerial: loan.paidThroughMonthSerial,
      asOfDate,
    });
  }
  return loan;
}

router.post('/calculate-interest', authMiddleware, (req, res) => {
  try {
    const result = calculateBengaliInterest(req.body);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

router.get('/', authMiddleware, async (req, res) => {
  try {
    const { status, q, custody } = req.query;
    const filter = {};
    if (status && status !== 'ALL') filter.status = status;
    if (custody && custody !== 'ALL') filter['custody.locationType'] = custody;
    if (q) {
      filter.$or = [
        { loanNumber: { $regex: q, $options: 'i' } },
        { packetBarcode: { $regex: q, $options: 'i' } },
      ];
    }
    const loans = await Loan.find(filter)
      .populate('customer', 'name mobile address livePhoto kycDocType kycDocNumber')
      .sort({ createdAt: -1 })
      .limit(100);

    const enriched = loans.map((l) => attachLiveInterest(l));
    return res.json({ loans: enriched });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/barcode/:code', authMiddleware, async (req, res) => {
  try {
    const code = String(req.params.code || '').trim();
    const loan = await Loan.findOne({
      $or: [{ packetBarcode: code }, { loanNumber: code }],
    }).populate('customer');
    if (!loan) return res.status(404).json({ error: 'No loan found for this barcode' });
    return res.json({ loan: attachLiveInterest(loan) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/', authMiddleware, async (req, res) => {
  try {
    const {
      customerId,
      ornaments,
      principalAmount,
      monthlyInterestRate,
      pledgeDate,
      tenureMonths = 12,
      custody = { locationType: 'SHOP_LOCKER', lockerNumber: 'L-01' },
      ownerPin,
      language = 'bn',
      offlineClientId,
    } = req.body;

    if (!customerId || !Array.isArray(ornaments) || ornaments.length === 0 || !principalAmount) {
      return res.status(400).json({ error: 'Customer, ornaments, and principal amount are required' });
    }

    const customer = await Customer.findById(customerId);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });

    const hasManualWeightOverride = ornaments.some((o) => o.weightSource === 'MANUAL_OVERRIDE');
    if (hasManualWeightOverride && req.user.role !== 'OWNER') {
      const owner = await verifyOwnerPin(ownerPin);
      if (!owner) {
        return res.status(403).json({
          error: 'Owner PIN required for manual weight override when digital scale is bypassed',
        });
      }
    }

    const pDate = pledgeDate ? new Date(pledgeDate) : new Date();
    const pledgeBn = gregorianToBengali(pDate);
    const count = await Loan.countDocuments();
    const seq = String(count + 1).padStart(5, '0');
    const year = pDate.getFullYear();
    const loanNumber = `GL-${year}-${seq}`;
    const packetBarcode = `SK${year}${seq}`;

    const loan = await Loan.create({
      loanNumber,
      packetBarcode,
      customer: customer._id,
      ornaments,
      principalAmount: Number(principalAmount),
      remainingPrincipal: Number(principalAmount),
      monthlyInterestRate: Number(monthlyInterestRate ?? customer.customInterestRate ?? 2.0),
      pledgeDate: pDate,
      pledgeBengaliDate: pledgeBn,
      paidThroughMonthSerial: pledgeBn.monthSerial - 1,
      tenureMonths: Number(tenureMonths),
      custody,
      status: 'ACTIVE',
      createdBy: req.user.name,
      offlineClientId,
    });

    // Auto-post to Shopkeepers' Account (cash outflow DEBIT)
    await postLedgerByCode('SHOPKEEPERS', {
      type: 'DEBIT',
      amountOrWeight: loan.principalAmount,
      description: `Loan Disbursed: ${loan.loanNumber} (${customer.name})`,
      referenceLoan: loan._id,
      createdBy: req.user.name,
    });

    // Auto-post metal weights to Gold / Silver / Brass-Bronze ledgers (CREDIT inflow)
    const metalTotals = { GOLD: 0, SILVER: 0, BRASS_BRONZE: 0 };
    for (const orn of ornaments) {
      const m = orn.metalType || 'GOLD';
      metalTotals[m] = (metalTotals[m] || 0) + Number(orn.netWeightGrams || 0);
    }
    for (const [metal, weight] of Object.entries(metalTotals)) {
      if (weight > 0) {
        await postLedgerByCode(metal, {
          type: 'CREDIT',
          amountOrWeight: weight,
          description: `Collateral Intake: ${loan.loanNumber} (${loan.packetBarcode})`,
          referenceLoan: loan._id,
          createdBy: req.user.name,
        });
      }
    }

    // If pledged onward to Mahajan, post to Mahajani Accounts
    if (custody.locationType === 'MAHAJAN') {
      await postLedgerByCode('MAHAJANI', {
        type: 'CREDIT',
        amountOrWeight: loan.principalAmount,
        description: `Onward Pledge to ${custody.mahajanName || 'Mahajan'} (Slip: ${custody.mahajanSlipNo || '-'}) - ${loan.loanNumber}`,
        referenceLoan: loan._id,
        createdBy: req.user.name,
      });
    }

    await recordAudit({
      entityType: 'LOAN',
      entityId: loan._id,
      action: 'CREATE',
      performedBy: req.user.name,
      approvedByOwner: hasManualWeightOverride,
      newValue: {
        loanNumber: loan.loanNumber,
        principalAmount: loan.principalAmount,
        custody: loan.custody,
      },
    });

    await triggerSmsAlert({
      mobile: customer.mobile,
      eventType: 'NEW_PLEDGE',
      language,
      loanNumber: loan.loanNumber,
      amount: loan.principalAmount,
      customerName: customer.name,
    });

    const populated = await Loan.findById(loan._id).populate('customer');
    return res.status(201).json({ loan: attachLiveInterest(populated) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/:id/part-payment', authMiddleware, async (req, res) => {
  try {
    const {
      paymentDate,
      interestPaid,
      principalPaid = 0,
      notes = '',
      language = 'bn',
    } = req.body;

    const loan = await Loan.findById(req.params.id).populate('customer');
    if (!loan) return res.status(404).json({ error: 'Loan not found' });
    if (loan.status === 'REDEEMED') {
      return res.status(400).json({ error: 'Loan is already redeemed' });
    }

    const pDate = paymentDate ? new Date(paymentDate) : new Date();
    const calc = calculateBengaliInterest({
      remainingPrincipal: loan.remainingPrincipal,
      monthlyInterestRate: loan.monthlyInterestRate,
      pledgeDate: loan.pledgeDate,
      paidThroughMonthSerial: loan.paidThroughMonthSerial,
      asOfDate: pDate,
    });

    const intPaid = Number(interestPaid ?? calc.accruedInterest);
    const prinPaid = Math.min(loan.remainingPrincipal, Math.max(0, Number(principalPaid)));
    const newRemainingPrincipal = Math.max(0, loan.remainingPrincipal - prinPaid);
    const nextPaidThrough = getNextPaidThroughSerial(loan.pledgeDate, pDate);

    loan.repayments.push({
      date: pDate,
      bengaliDateStr: calc.evalBengaliDate.formattedEn,
      interestPaid: intPaid,
      principalPaid: prinPaid,
      remainingPrincipalAfter: newRemainingPrincipal,
      paidThroughMonthSerialAfter: nextPaidThrough,
      notes,
      recordedBy: req.user.name,
    });

    const oldSnapshot = {
      remainingPrincipal: loan.remainingPrincipal,
      paidThroughMonthSerial: loan.paidThroughMonthSerial,
      status: loan.status,
    };

    loan.remainingPrincipal = newRemainingPrincipal;
    loan.paidThroughMonthSerial = nextPaidThrough;
    loan.status = newRemainingPrincipal === 0 ? 'REDEEMED' : 'PART_PAID';
    if (newRemainingPrincipal === 0) {
      loan.redemption = {
        redeemedAt: pDate,
        totalInterestPaid: loan.repayments.reduce((s, r) => s + r.interestPaid, 0),
        totalPrincipalPaid: loan.principalAmount,
      };
    }

    await loan.save();

    const totalCollected = intPaid + prinPaid;
    await postLedgerByCode('SHOPKEEPERS', {
      type: 'CREDIT',
      amountOrWeight: totalCollected,
      description: `Part-Payment (${loan.loanNumber}): Int ₹${intPaid} + Prin ₹${prinPaid}`,
      referenceLoan: loan._id,
      createdBy: req.user.name,
    });

    await recordAudit({
      entityType: 'LOAN',
      entityId: loan._id,
      action: 'PART_PAYMENT',
      performedBy: req.user.name,
      oldValue: oldSnapshot,
      newValue: {
        remainingPrincipal: loan.remainingPrincipal,
        paidThroughMonthSerial: loan.paidThroughMonthSerial,
        interestPaid: intPaid,
        principalPaid: prinPaid,
      },
    });

    await triggerSmsAlert({
      mobile: loan.customer.mobile,
      eventType: 'PART_PAYMENT',
      language,
      loanNumber: loan.loanNumber,
      amount: totalCollected,
      customerName: loan.customer.name,
    });

    return res.json({ loan: attachLiveInterest(loan) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/:id/redeem', authMiddleware, async (req, res) => {
  try {
    const {
      redemptionDate,
      interestPaid,
      isLostReceipt = false,
      livePhotoWithJewelry = '',
      indemnityDocImage = '',
      language = 'bn',
    } = req.body;

    const loan = await Loan.findById(req.params.id).populate('customer');
    if (!loan) return res.status(404).json({ error: 'Loan not found' });
    if (loan.status === 'REDEEMED') {
      return res.status(400).json({ error: 'Loan is already redeemed' });
    }

    if (isLostReceipt && (!livePhotoWithJewelry || !indemnityDocImage)) {
      return res.status(400).json({
        error:
          'Lost Receipt Safeguard: Live photo of customer holding jewelry and signed indemnity/ID document are mandatory.',
      });
    }

    const rDate = redemptionDate ? new Date(redemptionDate) : new Date();
    const calc = calculateBengaliInterest({
      remainingPrincipal: loan.remainingPrincipal,
      monthlyInterestRate: loan.monthlyInterestRate,
      pledgeDate: loan.pledgeDate,
      paidThroughMonthSerial: loan.paidThroughMonthSerial,
      asOfDate: rDate,
    });

    const finalInterest = Number(interestPaid ?? calc.accruedInterest);
    const finalPrincipal = loan.remainingPrincipal;

    loan.repayments.push({
      date: rDate,
      bengaliDateStr: calc.evalBengaliDate.formattedEn,
      interestPaid: finalInterest,
      principalPaid: finalPrincipal,
      remainingPrincipalAfter: 0,
      paidThroughMonthSerialAfter: calc.evalBengaliDate.monthSerial,
      notes: isLostReceipt ? 'Full Redemption (Lost Receipt Protocol)' : 'Full Redemption',
      recordedBy: req.user.name,
    });

    loan.remainingPrincipal = 0;
    loan.status = 'REDEEMED';
    loan.redemption = {
      redeemedAt: rDate,
      totalInterestPaid: loan.repayments.reduce((s, r) => s + r.interestPaid, 0),
      totalPrincipalPaid: loan.principalAmount,
      lostReceiptProtocol: {
        isLostReceipt: Boolean(isLostReceipt),
        livePhotoWithJewelry,
        indemnityDocImage,
        verifiedBy: req.user.name,
      },
    };

    await loan.save();

    await postLedgerByCode('SHOPKEEPERS', {
      type: 'CREDIT',
      amountOrWeight: finalInterest + finalPrincipal,
      description: `Loan Redeemed (${loan.loanNumber}): Prin ₹${finalPrincipal} + Int ₹${finalInterest}`,
      referenceLoan: loan._id,
      createdBy: req.user.name,
    });

    // Release metal weight from Gold / Silver / Brass-Bronze ledgers (DEBIT outflow)
    const metalTotals = { GOLD: 0, SILVER: 0, BRASS_BRONZE: 0 };
    for (const orn of loan.ornaments) {
      const m = orn.metalType || 'GOLD';
      metalTotals[m] = (metalTotals[m] || 0) + Number(orn.netWeightGrams || 0);
    }
    for (const [metal, weight] of Object.entries(metalTotals)) {
      if (weight > 0) {
        await postLedgerByCode(metal, {
          type: 'DEBIT',
          amountOrWeight: weight,
          description: `Collateral Released: ${loan.loanNumber} (${loan.packetBarcode})`,
          referenceLoan: loan._id,
          createdBy: req.user.name,
        });
      }
    }

    await recordAudit({
      entityType: 'LOAN',
      entityId: loan._id,
      action: isLostReceipt ? 'LOST_RECEIPT_REDEEM' : 'REDEEM',
      performedBy: req.user.name,
      newValue: {
        loanNumber: loan.loanNumber,
        finalPrincipal,
        finalInterest,
        isLostReceipt,
      },
    });

    await triggerSmsAlert({
      mobile: loan.customer.mobile,
      eventType: 'ITEM_RELEASE',
      language,
      loanNumber: loan.loanNumber,
      amount: finalPrincipal + finalInterest,
      customerName: loan.customer.name,
    });

    return res.json({ loan: attachLiveInterest(loan) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', authMiddleware, async (req, res) => {
  try {
    const { ownerPin, ...updates } = req.body;
    const owner = await verifyOwnerPin(ownerPin);
    if (!owner) {
      return res.status(403).json({ error: 'Owner approval PIN required to modify loan records' });
    }

    const loan = await Loan.findById(req.params.id);
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const oldSnapshot = loan.toObject();
    Object.assign(loan, updates);
    await loan.save();

    await recordAudit({
      entityType: 'LOAN',
      entityId: loan._id,
      action: 'UPDATE',
      performedBy: req.user.name,
      approvedByOwner: true,
      oldValue: oldSnapshot,
      newValue: updates,
      notes: `Approved by ${owner.name}`,
    });

    const populated = await Loan.findById(loan._id).populate('customer');
    return res.json({ loan: attachLiveInterest(populated) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
