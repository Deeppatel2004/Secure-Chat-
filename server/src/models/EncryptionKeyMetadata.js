import mongoose from 'mongoose';

// One record per browser. Only public information is ever stored here.
const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deviceId: { type: String, required: true },
    publicKey: { type: String, required: true },
    fingerprint: { type: String, required: true },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
schema.index({ userId: 1, deviceId: 1 }, { unique: true });

export const EncryptionKeyMetadata = mongoose.model('EncryptionKeyMetadata', schema);