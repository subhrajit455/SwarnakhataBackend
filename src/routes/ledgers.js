import express from 'express';
import Ledger from '../models/Ledger.js';
import LedgerEntry from '../models/LedgerEntry.js';
import { authMiddleware } from '../middleware/auth.js';
import { recordAudit, verifyOwnerPin } from '../utils/helpers.js';

const router = express.Router();

router.get('/', authMiddleware, async (req, res) => {
  try {
    const ledgers = await Ledger.find().sort({ isCore: -1, createdAt: 1 });
    return res.json({ ledgers });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/', authMiddleware, async (req, res) => {
  try {
    const { code, nameEn, nameBn, unit = 'INR', description = '' } = req.body;
    if (!nameEn) return res.status(400).json({ error: 'Ledger name is required' });
    const cleanCode = (code || nameEn.replace(/[^a-zA-Z0-9]/g, '_')).toUpperCase();
    const ledger = await Ledger.create({
      code: cleanCode,
      nameEn,
      nameBn: nameBn || nameEn,
      unit,
      isCore: false,
      description,
    });
    await recordAudit({
      entityType: 'LEDGER',
      entityId: ledger._id,
      action: 'CREATE',
      performedBy: req.user.name,
      newValue: ledger.toObject(),
    });
    return res.status(201).json({ ledger });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const owner = await verifyOwnerPin(req.body.ownerPin || req.query.ownerPin);
    if (!owner) {
      return res.status(403).json({ error: 'Owner PIN required to remove a ledger' });
    }
    const ledger = await Ledger.findById(req.params.id);
    if (!ledger) return res.status(404).json({ error: 'Ledger not found' });
    if (ledger.isCore) {
      return res.status(400).json({ error: 'Core ledgers cannot be deleted' });
    }
    await LedgerEntry.deleteMany({ ledger: ledger._id });
    await ledger.deleteOne();
    await recordAudit({
      entityType: 'LEDGER',
      entityId: req.params.id,
      action: 'DELETE',
      performedBy: req.user.name,
      approvedByOwner: true,
      oldValue: ledger.toObject(),
    });
    return res.json({ deleted: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Khata Tally / Audit View with running balance & date filtering
router.get('/:id/entries', authMiddleware, async (req, res) => {
  try {
    const { from, to } = req.query;
    const filter = { ledger: req.params.id };
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) {
        const end = new Date(to);
        end.setHours(23, 59, 59, 999);
        filter.date.$lte = end;
      }
    }

    const entries = await LedgerEntry.find(filter).sort({ date: 1, createdAt: 1 });
    let runningBalance = 0;
    const withBalance = entries.map((e) => {
      const obj = e.toObject();
      runningBalance += obj.type === 'CREDIT' ? obj.amountOrWeight : -obj.amountOrWeight;
      obj.runningBalance = Math.round(runningBalance * 1000) / 1000;
      return obj;
    });

    return res.json({
      entries: withBalance.reverse(), // Latest first for UI, with accurate running balance
      closingBalance: Math.round(runningBalance * 1000) / 1000,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/:id/entries', authMiddleware, async (req, res) => {
  try {
    const { date, type, amountOrWeight, description } = req.body;
    if (!type || !amountOrWeight || !description) {
      return res.status(400).json({ error: 'Type, amount/weight, and description are required' });
    }
    const entry = await LedgerEntry.create({
      ledger: req.params.id,
      date: date ? new Date(date) : new Date(),
      type,
      amountOrWeight: Number(amountOrWeight),
      description,
      createdBy: req.user.name,
    });
    await recordAudit({
      entityType: 'LEDGER_ENTRY',
      entityId: entry._id,
      action: 'CREATE',
      performedBy: req.user.name,
      newValue: entry.toObject(),
    });
    return res.status(201).json({ entry });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch('/entries/:entryId/verify', authMiddleware, async (req, res) => {
  try {
    const entry = await LedgerEntry.findById(req.params.entryId);
    if (!entry) return res.status(404).json({ error: 'Entry not found' });

    entry.verified = !entry.verified;
    entry.verifiedBy = entry.verified ? req.user.name : '';
    entry.verifiedAt = entry.verified ? new Date() : null;
    await entry.save();

    return res.json({ entry });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
