import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Ledger from '../models/Ledger.js';

const CORE_LEDGERS = [
  {
    code: 'MAHAJANI',
    nameEn: 'Mahajani Accounts',
    nameBn: 'মহাজনি হিসাব',
    unit: 'INR',
    isCore: true,
    description: 'Wholesaler / financier onward-pledge & settlement accounts',
  },
  {
    code: 'SHOPKEEPERS',
    nameEn: "Shopkeepers' Accounts",
    nameBn: 'দোকানদার হিসাব',
    unit: 'INR',
    isCore: true,
    description: 'Daily shop counter cash inflow, loan disbursements & expenses',
  },
  {
    code: 'GOLD',
    nameEn: 'Gold',
    nameBn: 'স্বর্ণ (সোনা)',
    unit: 'GRAMS',
    isCore: true,
    description: 'Net gold weight in shop locker and Mahajan custody',
  },
  {
    code: 'SILVER',
    nameEn: 'Silver',
    nameBn: 'রূপা',
    unit: 'GRAMS',
    isCore: true,
    description: 'Net silver ornament weight in custody',
  },
  {
    code: 'BRASS_BRONZE',
    nameEn: 'Brass / Bronze (Pital-Kansa)',
    nameBn: 'পিতল-কাঁসা',
    unit: 'GRAMS',
    isCore: true,
    description: 'Traditional brass and bronze utensil/collateral stock',
  },
];

export async function bootstrapDefaults() {
  const userCount = await User.countDocuments();
  if (userCount === 0) {
    const ownerPass = await bcrypt.hash('owner123', 10);
    const staffPass = await bcrypt.hash('staff123', 10);
    const ownerPin = await bcrypt.hash(process.env.OWNER_DEFAULT_PIN || '1234', 10);

    await User.insertMany([
      {
        name: 'Shop Owner (Malik)',
        username: 'owner',
        passwordHash: ownerPass,
        role: 'OWNER',
        ownerPinHash: ownerPin,
      },
      {
        name: 'Counter Staff',
        username: 'staff',
        passwordHash: staffPass,
        role: 'STAFF',
      },
    ]);
    console.log('Seeded default OWNER (owner/owner123, PIN 1234) and STAFF (staff/staff123)');
  }

  for (const ledger of CORE_LEDGERS) {
    await Ledger.updateOne(
      { code: ledger.code },
      { $setOnInsert: ledger },
      { upsert: true }
    );
  }
}
