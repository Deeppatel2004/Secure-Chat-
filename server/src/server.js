import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDb, isDbConnected } from './config/db.js';
import { loadEnv } from './config/env.js';

async function start() {
  const env = loadEnv();
  await connectDb(env.MONGODB_URI);
  console.log('Database connected');

  const app = createApp({ isDbConnected });
  // 127.0.0.1 keeps the development server private to this computer.
  const server = app.listen(env.PORT, '127.0.0.1', (error) => {
    if (error) throw error;
    console.log(`Server running on http://localhost:${env.PORT}`);
  });

  process.once('SIGINT', () => {
    server.close();
    mongoose.disconnect();
  });
}

start().catch((error) => {
  console.error(`Could not start: ${error.message}`);
  process.exit(1);
});