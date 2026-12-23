import mongoose from 'mongoose';

// Blocks query operators sneaked into user input (NoSQL injection).
mongoose.set('sanitizeFilter', true);
mongoose.set('strictQuery', true);

export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
}

export const isDbConnected = () => mongoose.connection.readyState === 1;