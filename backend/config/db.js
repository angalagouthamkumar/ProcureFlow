import mongoose from 'mongoose';
import { validateMongoUri } from './env.js';

const READY_STATE_LABELS = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
});

let listenersRegistered = false;

function formatSafeTarget(connection) {
  const host = connection?.host || 'unknown-host';
  const name = connection?.name || 'unknown-db';
  return `${host}/${name}`;
}

function registerConnectionListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    if (process.env.NODE_ENV !== 'test') {
      console.info(`[db] MongoDB connected: ${formatSafeTarget(mongoose.connection)}`);
    }
  });

  mongoose.connection.on('reconnected', () => {
    if (process.env.NODE_ENV !== 'test') {
      console.info(`[db] MongoDB reconnected: ${formatSafeTarget(mongoose.connection)}`);
    }
  });

  mongoose.connection.on('disconnected', () => {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[db] MongoDB disconnected');
    }
  });

  mongoose.connection.on('error', (err) => {
    if (process.env.NODE_ENV !== 'test') {
      console.error(`[db] MongoDB connection error: ${err?.message || 'Unknown error'}`);
    }
  });
}

export async function connectDB(uri) {
  const validatedUri = validateMongoUri(uri || process.env.MONGO_URI);
  registerConnectionListeners();

  mongoose.set('strictQuery', true);
  mongoose.set('sanitizeFilter', false);

  const connection = await mongoose.connect(validatedUri, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 20,
    minPoolSize: 2,
    autoIndex: process.env.NODE_ENV !== 'production',
  });

  return connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState === 0) return;
  await mongoose.disconnect();
}

export function getDBStatus() {
  const readyState = mongoose.connection.readyState;
  return {
    state: READY_STATE_LABELS[readyState] || 'unknown',
    isConnected: readyState === 1,
  };
}
