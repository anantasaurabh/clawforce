import admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Using backend/service-account-alpha.json to update the clawhub-alpha environment
const serviceAccountPath = path.join(__dirname, '../service-account.json'); 
const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

async function backfillCollection(collName) {
  console.log(`Checking collection ${collName}...`);
  const tasksRef = db.collection(collName);
  const snap = await tasksRef.where('status', '==', 'completed').get();
  
  let backfilledCount = 0;
  
  for (const doc of snap.docs) {
    const task = doc.data();
    const agentId = task.agentId?.toLowerCase() || '';
    
    // Only target image/asset creators
    if (agentId.includes('creator') || agentId.includes('generator') || agentId === 'pictor') {
      if (!task.mediaUrl) {
        // Retrieve comments to search for Media URL
        const commentsRef = doc.ref.collection('comments');
        const commentsSnap = await commentsRef.get();
        
        let foundUrl = null;
        commentsSnap.docs.forEach(cDoc => {
          const cData = cDoc.data();
          const content = cData.content || '';
          const match = content.match(/(https:\/\/cdn\.altovation\.in\/[^\s]+)/i) || content.match(/(https?:\/\/[^\s]+)/i);
          if (match) {
            foundUrl = match[0];
          }
        });
        
        if (foundUrl) {
          await doc.ref.update({
            mediaUrl: foundUrl,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          });
          console.log(`[Backfill] Updated task ${doc.id} (#OP-${doc.id.slice(-4).toUpperCase()}) with mediaUrl: ${foundUrl}`);
          backfilledCount++;
        }
      }
    }
  }
  
  return backfilledCount;
}

async function migrate() {
  console.log('Starting migration: Backfilling mediaUrl for completed creator tasks...');
  const count1 = await backfillCollection('artifacts/clwhq-001/public/data/tasks');
  const count2 = await backfillCollection('artifacts/clwhq-001/public/data/silent_tasks');
  console.log(`Backfill finished. Total backfilled tasks: ${count1 + count2}`);
}

migrate().catch(console.error);
