import mongoose from 'mongoose';

// A file that was encrypted in the sender's browser. The server has no key for it.
const schema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    peerId: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

export const Attachment = mongoose.model('Attachment', schema);