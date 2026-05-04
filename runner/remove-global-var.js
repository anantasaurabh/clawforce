import admin from 'firebase-admin';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || path.join(__dirname, 'service-account.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccountPath),
  projectId: process.env.GCLOUD_PROJECT
});

const db = admin.firestore();

async function removeGlobalVar() {
  const globalVarsRef = db.collection('artifacts/clwhq-001/public/data/globalVars').doc('settings');
  try {
    await globalVarsRef.update({
      CLAWFORCE_BACKEND_URL: admin.firestore.FieldValue.delete()
    });
    console.log('Successfully removed CLAWFORCE_BACKEND_URL from Firestore.');
  } catch (error) {
    console.error('Error removing global var:', error.message);
  }
}

removeGlobalVar().then(() => process.exit());
