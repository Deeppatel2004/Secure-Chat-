import mongoose from 'mongoose';

// Something waiting for one device: an encrypted message, or a delivery or read receipt.
// The server cannot read message contents.
const schema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['message', 'delivered', 'read'], required: true },
    toUserId: { type: String, required: true },
    toDeviceId: { type: String, required: true },
    fromUserId: { type: String, required: true },
    fromUsername: { type: String, required: true },
    fromDeviceId: { type: String, required: true },
    peerId: { type: String, required: true },
    peerUsername: { type: String, required: true },
    clientId: { type: String, required: true },
    roomId: { type: String }, // set only for group messages
    groupId: { type: String },
    welcome: { type: String, maxlength: 60000 },
    message: { type: String, maxlength: 20000 },
    sentAt: { type: Number, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: false },
);
schema.index({ toUserId: 1, toDeviceId: 1 });

export const ChatItem = mongoose.model('ChatItem', schema);