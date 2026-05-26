const admin = require('firebase-admin');
const serviceAccount = require('../backend/service-account-alpha.json');

if (admin.apps.length === 0) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

async function migrate() {
  console.log('🚀 Starting migration: Register Meta Ads Specialist Agent...');
  
  const agentRef = db.collection('artifacts/clwhq-001/public/data/agents').doc('meta-ad-manager');
  const snap = await agentRef.get();

  if (snap.exists) {
    console.log('✅ Meta Ads Specialist agent already registered.');
    return;
  }

  await agentRef.set({
    id: 'meta-ad-manager',
    name: 'Meta Ads Specialist',
    description: 'Automates Meta Ad campaign creation, management, signals, and insights performance reporting.',
    category: 'marketing',
    tier: 'premium',
    icon: 'BarChart',
    configFields: [],
    releaseStatus: '',
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });

  console.log('✅ Successfully registered Meta Ads Specialist agent in public/data/agents.');
}

migrate().catch(err => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
