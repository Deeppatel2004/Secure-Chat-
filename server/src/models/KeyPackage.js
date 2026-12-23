import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deviceId: { type: String, required: true },
    data: { type: String, required: true, maxlength: 4000 },
  },
  { timestamps: true },
);
schema.index({ userId: 1, deviceId: 1 });

export const KeyPackage = mongoose.model('KeyPackage', schema);