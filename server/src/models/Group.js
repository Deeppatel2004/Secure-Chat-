import mongoose from 'mongoose';

// Who belongs to a group. Message contents are never stored here.
const schema = new mongoose.Schema(
  {
    // The details below are not end-to-end encrypted: the server can read them.
    name: { type: String, required: true, maxlength: 50 },
    description: { type: String, maxlength: 300, default: '' },
    picture: { type: String, maxlength: 40000, default: '' },
    whoCanSend: { type: String, enum: ['everyone', 'admins'], default: 'everyone' },
    whoCanEdit: { type: String, enum: ['everyone', 'admins'], default: 'admins' },
    createdBy: { type: String, required: true },
    memberIds: { type: [String], required: true, index: true },
    adminIds: { type: [String], default: [] },
    formerIds: { type: [String], default: [] }, // people who left or were removed
  },
  { timestamps: true },
);

export const Group = mongoose.model('Group', schema);