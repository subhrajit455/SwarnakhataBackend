import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { connectDB } from './config/db.js';
import { bootstrapDefaults } from './utils/bootstrap.js';
import authRoutes from './routes/auth.js';
import customerRoutes from './routes/customers.js';
import loanRoutes from './routes/loans.js';
import ledgerRoutes from './routes/ledgers.js';
import portalRoutes from './routes/portal.js';
import reportRoutes from './routes/reports.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '15mb' })); // Support base64 webcam/KYC/jewelry photos
app.use(morgan('dev'));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'SwarnaKhata Gold Loan API', time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/ledgers', ledgerRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/reports', reportRoutes);

async function start() {
  await connectDB();
  await bootstrapDefaults();
  app.listen(PORT, () => {
    console.log(`SwarnaKhata API running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
