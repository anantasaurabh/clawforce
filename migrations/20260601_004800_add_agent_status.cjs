const admin = require('firebase-admin');
const serviceAccount = require('../backend/service-account-alpha.json');

if (admin.apps.length === 0) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

async function migrate() {
  console.log('🚀 Starting migration: Initialize Agent status field...');
  
  const agentsRef = db.collection('artifacts/clwhq-001/public/data/agents');
  const snapshot = await agentsRef.get();
  
  if (snapshot.empty) {
    console.log('✅ No agents found to migrate.');
    return;
  }

  const batch = db.batch();
  let count = 0;

  snapshot.docs.forEach(doc => {
    const data = doc.data();
    if (data.status === undefined) {
      batch.update(doc.ref, { status: 'published' });
      count++;
    }
  });

  if (count > 0) {
    await batch.commit();
    console.log(`✅ Successfully initialized status to 'published' for ${count} agents.`);
  } else {
    console.log('✅ All agents already have status initialized.');
  }
}

migrate().catch(err => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
