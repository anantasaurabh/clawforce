import admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const devServiceAccount = path.join(__dirname, 'service-account-dev.json');
const alphaServiceAccount = path.join(__dirname, 'service-account-alpha.json');

if (!fs.existsSync(devServiceAccount)) {
  console.error(`Dev service account file not found: ${devServiceAccount}`);
  process.exit(1);
}

if (!fs.existsSync(alphaServiceAccount)) {
  console.error(`Alpha service account file not found: ${alphaServiceAccount}`);
  process.exit(1);
}

console.log('Initializing Firebase applications...');
const devApp = admin.initializeApp({
  credential: admin.credential.cert(devServiceAccount)
}, 'dev');

const alphaApp = admin.initializeApp({
  credential: admin.credential.cert(alphaServiceAccount)
}, 'alpha');

const devDb = devApp.firestore();
const alphaDb = alphaApp.firestore();
const alphaAuth = alphaApp.auth();

const APP_ID = 'clwhq-001';
const ROOT = `artifacts/${APP_ID}`;

// User and execution collections to completely clear/wipe in Alpha, but NOT sync from Dev
const COLLECTIONS_TO_CLEAR_ONLY = [
  `${ROOT}/public/data/users`,
  `${ROOT}/public/data/missions`,
  `${ROOT}/public/data/tasks`,
  `${ROOT}/public/data/silent_tasks`,
  `${ROOT}/public/data/pending_posts`,
  `${ROOT}/userConfigs`,
  `${ROOT}/userAuthorizations`,
  `${ROOT}/metricsCache`
];

// System configuration and metadata collections to clear and sync from Dev to Alpha
const COLLECTIONS_TO_SYNC = [
  `${ROOT}/public/data/agents`,
  `${ROOT}/public/data/packages`,
  `${ROOT}/public/data/categories`,
  `${ROOT}/public/data/global_vars`,
  `${ROOT}/authGroups`,
  `${ROOT}/authApps`,
  `${ROOT}/commanders`
];

// Helper to recursively delete a collection and all its subcollections
async function deleteCollectionRecursively(collRef) {
  const snapshot = await collRef.get();
  if (snapshot.empty) return;

  console.log(`Clearing collection: ${collRef.path} (${snapshot.size} documents)`);
  for (const doc of snapshot.docs) {
    // 1. Recursively find and delete subcollections
    try {
      const subcollections = await doc.ref.listCollections();
      for (const subcoll of subcollections) {
        await deleteCollectionRecursively(subcoll);
      }
    } catch (err) {
      console.warn(`  Warning listing subcollections for deletion in ${doc.ref.path}:`, err.message);
    }
    // 2. Delete the document itself
    await doc.ref.delete();
  }
}

// Helper to recursively copy a collection and all its subcollections
async function syncCollection(devCollRef, alphaCollRef) {
  const snapshot = await devCollRef.get();
  if (snapshot.empty) {
    console.log(`Syncing collection: ${devCollRef.path} (0 documents)`);
    return;
  }
  
  console.log(`Syncing collection: ${devCollRef.path} (${snapshot.size} documents)`);
  
  for (const doc of snapshot.docs) {
    const data = doc.data();
    const targetDocRef = alphaCollRef.doc(doc.id);
    
    // Copy the document to alpha (overwriting/setting values)
    await targetDocRef.set(data);
    console.log(`  Copied doc: ${doc.id}`);
    
    // Recursively sync any subcollections
    try {
      const subcollections = await doc.ref.listCollections();
      for (const subcoll of subcollections) {
        const targetSubCollRef = targetDocRef.collection(subcoll.id);
        await syncCollection(subcoll, targetSubCollRef);
      }
    } catch (err) {
      console.warn(`  Warning listing subcollections for ${doc.ref.path}:`, err.message);
    }
  }
}

// Helper to clear all Firebase Auth users in Alpha
async function clearAllAuthUsers(authInstance) {
  console.log('Clearing all users in Alpha Authentication...');
  let nextPageToken;
  let count = 0;
  do {
    const listUsersResult = await authInstance.listUsers(1000, nextPageToken);
    const uids = listUsersResult.users.map(user => user.uid);
    if (uids.length > 0) {
      await authInstance.deleteUsers(uids);
      count += uids.length;
    }
    nextPageToken = listUsersResult.pageToken;
  } while (nextPageToken);
  console.log(`Successfully deleted ${count} auth users from Alpha.`);
}

// Helper to seed a superadmin user on Alpha
async function seedSuperadmin(authInstance, dbInstance) {
  const email = 'admin@clawforce.hq';
  const password = 'DevClaw@99107';

  console.log(`\nSeeding superadmin account: ${email}...`);
  
  let userRecord;
  try {
    userRecord = await authInstance.getUserByEmail(email);
    console.log(`  User already exists in Auth with UID: ${userRecord.uid}`);
  } catch (err) {
    if (err.code === 'auth/user-not-found') {
      userRecord = await authInstance.createUser({
        email,
        password,
        displayName: 'Super Admin',
        emailVerified: true
      });
      console.log(`  Created Auth user with UID: ${userRecord.uid}`);
    } else {
      throw err;
    }
  }

  // Create profile document in Alpha Firestore under clwhq-001/public/data/users/{uid}
  const userDocRef = dbInstance.doc(`${ROOT}/public/data/users/${userRecord.uid}`);
  const userProfile = {
    displayName: 'Super Admin',
    email,
    role: 'admin',
    status: 'active',
    packageId: 'legacy-admin',
    avatar: 'SA',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    lastSeen: admin.firestore.FieldValue.serverTimestamp()
  };
  
  await userDocRef.set(userProfile);
  console.log(`  Created Firestore profile for superadmin at ${userDocRef.path}`);
}

async function run() {
  console.log('Starting dev to alpha Firestore database sync (Clean Sync + Seed)...');
  
  // 1. Delete all user accounts in Alpha Firebase Auth
  console.log('\n--- PHASE 1: CLEARING FIREBASE AUTH USERS in alpha ---');
  await clearAllAuthUsers(alphaAuth);
  
  // 2. Delete target user-specific and sync-target collections in Alpha Firestore
  console.log('\n--- PHASE 2: CLEARING USER DATA & SYNC TARGETS in alpha ---');
  for (const collPath of COLLECTIONS_TO_CLEAR_ONLY) {
    const alphaColl = alphaDb.collection(collPath);
    await deleteCollectionRecursively(alphaColl);
  }
  for (const collPath of COLLECTIONS_TO_SYNC) {
    const alphaColl = alphaDb.collection(collPath);
    await deleteCollectionRecursively(alphaColl);
  }
  
  // 3. Copy system configuration collections from Dev to Alpha
  console.log('\n--- PHASE 3: SYNCING SYSTEM CONFIGS from dev to alpha ---');
  for (const collPath of COLLECTIONS_TO_SYNC) {
    const devColl = devDb.collection(collPath);
    const alphaColl = alphaDb.collection(collPath);
    await syncCollection(devColl, alphaColl);
  }
  
  // 4. Seed the default superadmin user
  console.log('\n--- PHASE 4: SEEDING SUPERADMIN in alpha ---');
  await seedSuperadmin(alphaAuth, alphaDb);
  
  console.log('\nFirestore database sync and seeding completed successfully!');
  process.exit(0);
}

run().catch(err => {
  console.error('Fatal error during database sync:', err);
  process.exit(1);
});
