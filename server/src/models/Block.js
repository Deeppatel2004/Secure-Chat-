import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    blockerId: { type: String, required: true },
    blockedId: { type: String, required: true },
    blockedUsername: { type: String, required: true },
  },
  { timestamps: true },
);
schema.index({ blockerId: 1, blockedId: 1 }, { unique: true });

export const Block = mongoose.model('Block', schema);