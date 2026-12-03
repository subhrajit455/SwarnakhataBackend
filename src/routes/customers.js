import express from 'express';
import Customer from '../models/Customer.js';
import Loan from '../models/Loan.js';
import { authMiddleware } from '../middleware/auth.js';
import { recordAudit, triggerSmsAlert, verifyOwnerPin } from '../utils/helpers.js';

const router = express.Router();

// In-memory OTP store for KYC verification (5 min TTL)
const otpStore = new Map();

router.get('/', authMiddleware, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const filter = q
      ? {
          $or: [
            { name: { $regex: q, $options: 'i' } },
            { mobile: { $regex: q, $options: 'i' } },
            { kycDocNumber: { $regex: q, $options: 'i' } },
          ],
        }
      : {};
    const customers = await Customer.find(filter).sort({ updatedAt: -1 }).limit(50);
    return res.json({ customers });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    const loans = await Loan.find({ customer: customer._id }).sort({ pledgeDate: -1 });
    return res.json({ customer, loans });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/send-otp', authMiddleware, async (req, res) => {
  try {
    const { mobile, language = 'bn' } = req.body;
    if (!mobile) return res.status(400).json({ error: 'Mobile number is required' });
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    otpStore.set(mobile, { otp, expiresAt: Date.now() + 5 * 60 * 1000 });

    await triggerSmsAlert({
      mobile,
      eventType: 'OTP',
      language,
      amount: otp,
    });

    // Return devOtp for local/demo testing alongside simulated SMS log
    return res.json({ sent: true, message: 'OTP sent via SMS gateway', devOtp: otp });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/verify-otp', authMiddleware, (req, res) => {
  const { mobile, otp } = req.body;
  const entry = otpStore.get(mobile);
  if (!entry || entry.expiresAt < Date.now()) {
    return res.status(400).json({ verified: false, error: 'OTP expired or not requested' });
  }
  if (entry.otp !== String(otp).trim()) {
    return res.status(400).json({ verified: false, error: 'Incorrect OTP' });
  }
  otpStore.delete(mobile);
  return res.json({ verified: true });
});

router.post('/', authMiddleware, async (req, res) => {
  try {
    const {
      name,
      mobile,
      alternateMobile,
      address,
      livePhoto,
      kycDocType,
      kycDocNumber,
      kycDocImage,
      otpVerified,
      customInterestRate,
      offlineClientId,
    } = req.body;

    if (!name || !mobile) {
      return res.status(400).json({ error: 'Customer name and mobile number are required' });
    }

    const customer = await Customer.create({
      name,
      mobile,
      alternateMobile,
      address,
      livePhoto,
      kycDocType,
      kycDocNumber,
      kycDocImage,
      otpVerified: Boolean(otpVerified),
      customInterestRate: customInterestRate ? Number(customInterestRate) : null,
      offlineClientId,
    });

    await recordAudit({
      entityType: 'CUSTOMER',
      entityId: customer._id,
      action: 'CREATE',
      performedBy: req.user.name,
      newValue: { name: customer.name, mobile: customer.mobile, kycDocType: customer.kycDocType },
    });

    return res.status(201).json({ customer });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', authMiddleware, async (req, res) => {
  try {
    const { ownerPin, ...updates } = req.body;
    const owner = await verifyOwnerPin(ownerPin);
    if (!owner) {
      return res.status(403).json({ error: 'Owner approval PIN required to edit customer records' });
    }

    const existing = await Customer.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Customer not found' });

    const oldSnapshot = existing.toObject();
    Object.assign(existing, updates);
    await existing.save();

    await recordAudit({
      entityType: 'CUSTOMER',
      entityId: existing._id,
      action: 'UPDATE',
      performedBy: req.user.name,
      approvedByOwner: true,
      oldValue: oldSnapshot,
      newValue: updates,
      notes: `Approved by ${owner.name}`,
    });

    return res.json({ customer: existing });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
