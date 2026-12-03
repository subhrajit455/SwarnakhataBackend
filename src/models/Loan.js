import mongoose from 'mongoose';

const ornamentSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, trim: true }, // e.g., Ring, Chain, Bangle
    metalType: {
      type: String,
      enum: ['GOLD', 'SILVER', 'BRASS_BRONZE'],
      default: 'GOLD',
    },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    purity: { type: String, required: true, default: '22K (916)' },
    grossWeightGrams: { type: Number, required: true, min: 0 },
    netWeightGrams: { type: Number, required: true, min: 0 },
    weightSource: {
      type: String,
      enum: ['SCALE_USB', 'MANUAL_OVERRIDE'],
      default: 'SCALE_USB',
    },
    photo: { type: String, default: '' },
  },
  { _id: false }
);

const repaymentSchema = new mongoose.Schema(
  {
    date: { type: Date, default: Date.now },
    bengaliDateStr: { type: String, default: '' },
    interestPaid: { type: Number, required: true, min: 0 },
    principalPaid: { type: Number, required: true, min: 0 },
    remainingPrincipalAfter: { type: Number, required: true, min: 0 },
    paidThroughMonthSerialAfter: { type: Number, required: true },
    notes: { type: String, default: '' },
    recordedBy: { type: String, default: 'Staff' },
  },
  { _id: true }
);

const loanSchema = new mongoose.Schema(
  {
    loanNumber: { type: String, required: true, unique: true, index: true },
    packetBarcode: { type: String, required: true, unique: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    ornaments: { type: [ornamentSchema], required: true },
    principalAmount: { type: Number, required: true, min: 1 },
    remainingPrincipal: { type: Number, required: true, min: 0 },
    monthlyInterestRate: { type: Number, required: true, min: 0 }, // e.g., 2.0 (%)
    pledgeDate: { type: Date, required: true, default: Date.now },
    pledgeBengaliDate: {
      year: Number,
      monthIndex: Number,
      day: Number,
      monthSerial: Number,
      monthNameEn: String,
      monthNameBn: String,
      formattedEn: String,
      formattedBn: String,
    },
    paidThroughMonthSerial: { type: Number, default: null },
    tenureMonths: { type: Number, default: 12 },
    custody: {
      locationType: {
        type: String,
        enum: ['SHOP_LOCKER', 'MAHAJAN'],
        default: 'SHOP_LOCKER',
      },
      lockerNumber: { type: String, default: '' },
      mahajanName: { type: String, default: '' },
      mahajanSlipNo: { type: String, default: '' },
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'PART_PAID', 'REDEEMED', 'DEFAULTED'],
      default: 'ACTIVE',
      index: true,
    },
    repayments: { type: [repaymentSchema], default: [] },
    redemption: {
      redeemedAt: { type: Date, default: null },
      totalInterestPaid: { type: Number, default: 0 },
      totalPrincipalPaid: { type: Number, default: 0 },
      lostReceiptProtocol: {
        isLostReceipt: { type: Boolean, default: false },
        livePhotoWithJewelry: { type: String, default: '' },
        indemnityDocImage: { type: String, default: '' },
        verifiedBy: { type: String, default: '' },
      },
    },
    createdBy: { type: String, default: 'Staff' },
    offlineClientId: { type: String, sparse: true },
  },
  { timestamps: true }
);

export default mongoose.model('Loan', loanSchema);
