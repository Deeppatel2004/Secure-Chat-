import mongoose from 'mongoose';

// "ownerId has sent contactId a message." Only then may contactId see owner's status.
const schema = new mongoose.Schema({
  ownerId: { type: String, required: true },
  contactId: { type: String, required: true },
});
schema.index({ ownerId: 1, contactId: 1 }, { unique: true });

export const Contact = mongoose.model('Contact', schema);