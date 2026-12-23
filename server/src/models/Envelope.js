import mongoose from 'mongoose';

// An encrypted message waiting for one device. The server cannot read it.
const schema = new mongoose.Schema(
  {
    toUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    toDeviceId: { type: String, required: true },
    fromUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fromUsername: { type: String, required: true },
    welcome: { type: String, required: true, maxlength: 20000 },
    message: { type: String, required: true, maxlength: 20000 },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);
schema.index({ toUserId: 1, toDeviceId: 1 });

export const Envelope = mongoose.model('Envelope', schema);