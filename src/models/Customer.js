import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    mobile: { type: String, required: true, trim: true, index: true },
    alternateMobile: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    livePhoto: { type: String, default: '' },
    kycDocType: {
      type: String,
      enum: ['AADHAAR', 'VOTER_ID', 'PAN', 'DRIVING_LICENSE', 'PASSPORT'],
      default: 'AADHAAR',
    },
    kycDocNumber: { type: String, trim: true, default: '' },
    kycDocImage: { type: String, default: '' },
    otpVerified: { type: Boolean, default: false },
    customInterestRate: { type: Number, default: null },
    offlineClientId: { type: String, sparse: true },
  },
  { timestamps: true }
);

customerSchema.index({ name: 'text', mobile: 'text' });

export default mongoose.model('Customer', customerSchema);
