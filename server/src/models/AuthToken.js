import mongoose from 'mongoose';

const authTokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['verify-email', 'reset-password'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    // MongoDB deletes the record some time after this moment.
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

export const AuthToken = mongoose.model('AuthToken', authTokenSchema);