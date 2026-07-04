import mongoose from 'mongoose';
import 'dotenv/config';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/medsecure';

let isConnected = false;

/**
 * Connect to MongoDB (idempotent — safe to call multiple times).
 */
export async function connectMongo() {
  if (isConnected) return;

  try {
    await mongoose.connect(MONGODB_URI);
    isConnected = true;
    console.log(`✅ MongoDB connected → ${MONGODB_URI}`);
  } catch (err) {
    console.error('❌ MongoDB connection error:', err.message);
    // Don't crash the whole server — SQLite still works
    // The verify-medicine endpoint will return a graceful error
  }

  mongoose.connection.on('error', (err) => {
    console.error('MongoDB runtime error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    isConnected = false;
    console.warn('⚠️  MongoDB disconnected');
  });
}

/**
 * Check if MongoDB is currently connected.
 */
export function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}

/**
 * Gracefully close the MongoDB connection.
 */
export async function closeMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
    isConnected = false;
    console.log('MongoDB connection closed.');
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  await closeMongo();
  process.exit(0);
});
