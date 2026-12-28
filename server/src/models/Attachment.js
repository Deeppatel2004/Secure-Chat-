import mongoose from 'mongoose';

// A file that was encrypted in the sender's browser. The server has no key for it.
const schema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    peerId: { type: String }, // set for private chat files
    roomId: { type: String }, // set for group files
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
    once: { type: Boolean, default: false }, // deleted after the recipient downloads it
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

export const Attachment = mongoose.model('Attachment', schema);