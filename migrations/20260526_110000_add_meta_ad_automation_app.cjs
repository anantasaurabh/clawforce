const admin = require('firebase-admin');
const serviceAccount = require('../backend/service-account-alpha.json');

if (admin.apps.length === 0) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

async function migrate() {
  console.log('🚀 Starting migration: Register Meta Ad Automation Application...');
  
  const appRef = db.collection('artifacts/clwhq-001/public/data/authApps').doc('meta_ad_automation');
  const snap = await appRef.get();

  if (snap.exists) {
    console.log('✅ Meta Ad Automation application already registered.');
    return;
  }

  await appRef.set({
    id: 'meta_ad_automation',
    groupId: 'facebook',
    name: 'Meta Ad Automation',
    shortDesc: 'Authorize to manage and automate Meta Ad campaigns.',
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });

  console.log('✅ Successfully registered Meta Ad Automation application in authApps.');
}

migrate().catch(err => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
