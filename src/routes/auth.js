import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { verifyOwnerPin } from '../utils/helpers.js';
import { authMiddleware } from '../middleware/auth.js';

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username: String(username || '').toLowerCase(), active: true });
    if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    const token = jwt.sign(
      { id: user._id, name: user.name, username: user.username, role: user.role },
      process.env.JWT_SECRET || 'swarnakhata_enterprise_jwt_secret_2026',
      { expiresIn: '7d' }
    );
    return res.json({
      token,
      user: { id: user._id, name: user.name, username: user.username, role: user.role },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/me', authMiddleware, (req, res) => {
  res.json({ user: req.user });
});

router.post('/verify-owner-pin', authMiddleware, async (req, res) => {
  try {
    const owner = await verifyOwnerPin(req.body.pin);
    if (!owner) {
      return res.status(403).json({ valid: false, error: 'Invalid Owner PIN' });
    }
    return res.json({ valid: true, ownerName: owner.name });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
