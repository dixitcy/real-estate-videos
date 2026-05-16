import { initializeApp, getApps } from "firebase-admin/app";
import { credential } from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";

// Helper function to properly format the private key
function formatPrivateKey(key) {
  if (!key) {
    throw new Error('Firebase private key is not configured');
  }
  
  // Handle different formats the key might be in
  const formatted = key
    .replace(/\\n/g, '\n') // Replace escaped newlines
    .replace(/"/g, '') // Remove any quotes
    .trim(); // Remove whitespace
  
  // Validate that it looks like a proper private key
  if (!formatted.includes('-----BEGIN PRIVATE KEY-----') || !formatted.includes('-----END PRIVATE KEY-----')) {
    throw new Error('Private key does not contain proper BEGIN/END markers');
  }
  
  return formatted;
}

// Get Firebase configuration from environment variables
let firebaseAdminConfig;

if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  // Use service account JSON if available
  try {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    firebaseAdminConfig = {
      credential: credential.cert(serviceAccount),
    };
  } catch (error) {
    throw new Error('Failed to parse FIREBASE_SERVICE_ACCOUNT JSON: ' + error.message);
  }
} else {
  // Fallback to individual environment variables
  if (!process.env.FIREBASE_PROJECT_ID) {
    throw new Error('FIREBASE_PROJECT_ID environment variable is not set');
  }
  if (!process.env.FIREBASE_CLIENT_EMAIL) {
    throw new Error('FIREBASE_CLIENT_EMAIL environment variable is not set');
  }
  if (!process.env.FIREBASE_PRIVATE_KEY) {
    throw new Error('FIREBASE_PRIVATE_KEY environment variable is not set');
  }

  const formattedPrivateKey = formatPrivateKey(process.env.FIREBASE_PRIVATE_KEY);

  firebaseAdminConfig = {
    credential: credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: formattedPrivateKey,
    }),
  };
}

console.log('Firebase config created, attempting to initialize...');

let app;
try {
  app = !getApps().length ? initializeApp(firebaseAdminConfig) : getApps()[0];
} catch (error) {
  console.error('Firebase Admin initialization error:', error.message);
  throw new Error(`Failed to initialize Firebase Admin: ${error.message}`);
}

// Get the Firestore instance from the initialized app
const firestore = getFirestore(app);

export { app, firestore };