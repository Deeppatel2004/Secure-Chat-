import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    emailVerifiedAt: { type: Date, default: null },
    picture: { type: String, default: '' }, // small JPEG; the server can see it
  },
  { timestamps: true },
);

export const User = mongoose.model('User', userSchema);