import admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The rule requires using backend/service-account-alpha.json to update the clawhub-alpha environment
const serviceAccountPath = path.join(__dirname, '../service-account-alpha.json'); 
const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

async function migrate() {
  console.log('Starting migration: Initializing token_metrics collection structure...');
  
  // Write a temp placeholder document to verify write permission and collection setup
  const tempRef = db.collection('artifacts/clwhq-001/public/data/token_metrics').doc('migration_placeholder');
  
  await tempRef.set({
    description: 'Collection initialized successfully by migration script 20260522_194755',
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });
  
  console.log('Temporary migration placeholder document written.');
  
  // Delete the placeholder to leave the DB clean
  await tempRef.delete();
  console.log('Temporary migration placeholder document removed. Collection verified.');
  console.log('Migration completed successfully');
}

migrate().catch(console.error);
