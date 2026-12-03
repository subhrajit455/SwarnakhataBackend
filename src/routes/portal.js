import express from 'express';
import Customer from '../models/Customer.js';
import Loan from '../models/Loan.js';
import { calculateBengaliInterest } from '../utils/bengaliCalendar.js';

const router = express.Router();

/**
 * Lightweight Customer Self-Service Portal
 * Login with Phone Number + Name (case-insensitive partial/full match)
 */
router.post('/lookup', async (req, res) => {
  try {
    const mobile = String(req.body.mobile || '').trim();
    const name = String(req.body.name || '').trim();
    if (!mobile || !name) {
      return res.status(400).json({ error: 'Phone number and Name are required' });
    }

    const customer = await Customer.findOne({
      mobile: { $regex: mobile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' },
      name: { $regex: name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' },
    }).select('name mobile address');

    if (!customer) {
      return res.status(404).json({ error: 'No matching borrower record found' });
    }

    const loans = await Loan.find({ customer: customer._id }).sort({ pledgeDate: -1 });
    const now = new Date();

    const enrichedLoans = loans.map((loan) => {
      const interest =
        loan.status === 'REDEEMED'
          ? { accruedInterest: 0, totalPayable: 0, billableMonths: 0, inGracePeriod: false }
          : calculateBengaliInterest({
              remainingPrincipal: loan.remainingPrincipal,
              monthlyInterestRate: loan.monthlyInterestRate,
              pledgeDate: loan.pledgeDate,
              paidThroughMonthSerial: loan.paidThroughMonthSerial,
              asOfDate: now,
            });

      const expiryDate = new Date(loan.pledgeDate);
      expiryDate.setMonth(expiryDate.getMonth() + (loan.tenureMonths || 12));
      const daysRemaining = Math.ceil((expiryDate - now) / (1000 * 60 * 60 * 24));

      return {
        loanNumber: loan.loanNumber,
        packetBarcode: loan.packetBarcode,
        status: loan.status,
        pledgeDate: loan.pledgeDate,
        pledgeBengaliDate: loan.pledgeBengaliDate,
        principalAmount: loan.principalAmount,
        remainingPrincipal: loan.remainingPrincipal,
        monthlyInterestRate: loan.monthlyInterestRate,
        tenureMonths: loan.tenureMonths,
        expiryDate,
        daysRemaining,
        ornaments: loan.ornaments.map((o) => ({
          type: o.type,
          metalType: o.metalType,
          quantity: o.quantity,
          purity: o.purity,
          netWeightGrams: o.netWeightGrams,
        })),
        interestBreakdown: interest,
      };
    });

    return res.json({ customer, loans: enrichedLoans });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
