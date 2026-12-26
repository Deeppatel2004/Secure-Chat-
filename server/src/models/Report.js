import mongoose from 'mongoose';

// sharedMessages holds only text the reporter chose to share.
// The server cannot prove that this text is genuine.
const schema = new mongoose.Schema(
  {
    reporterId: { type: String, required: true },
    reportedId: { type: String, required: true },
    reason: { type: String, required: true },
    details: { type: String, maxlength: 500 },
    sharedMessages: [{ type: String, maxlength: 2000 }],
  },
  { timestamps: true },
);

export const Report = mongoose.model('Report', schema);