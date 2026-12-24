import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  readReceipts: { type: Boolean, default: true },
  lastSeen: { type: Boolean, default: true },
  typing: { type: Boolean, default: true },
  lastSeenAt: { type: Date },
});

export const PrivacySettings = mongoose.model('PrivacySettings', schema);