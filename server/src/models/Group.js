import mongoose from 'mongoose';

// Who belongs to a group. Message contents are never stored here.
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, maxlength: 50 },
    createdBy: { type: String, required: true },
    memberIds: { type: [String], required: true, index: true },
  },
  { timestamps: true },
);

export const Group = mongoose.model('Group', schema);