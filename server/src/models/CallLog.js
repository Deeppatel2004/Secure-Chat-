import mongoose from 'mongoose';

// Who called whom, when and for how long. Never any audio.
// Not end-to-end encrypted: the server can read these details.
const schema = new mongoose.Schema({
  callerId: { type: String, required: true, index: true },
  calleeId: { type: String, required: true, index: true },
  outcome: { type: String, enum: ['answered', 'missed', 'declined'], required: true },
  startedAt: { type: Date, required: true },
  seconds: { type: Number, default: 0 },
    video: { type: Boolean, default: false },
  seen: { type: Boolean, default: false }, // has the called person seen a missed call?
});
// MongoDB deletes entries by itself after 90 days.
schema.index({ startedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const CallLog = mongoose.model('CallLog', schema);