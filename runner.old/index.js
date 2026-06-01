import admin from 'firebase-admin';
import { spawn } from 'child_process';
import dotenv from 'dotenv';
import { COLLECTIONS, getUserConfigPath, getUserAgentSettingsPath, getUserAuthsPath } from './constants.js';

import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultServiceAccountPath = path.join(__dirname, 'service-account.json');
const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || defaultServiceAccountPath;

// Initialize Firebase Admin
admin.initializeApp({
  credential: admin.credential.cert(serviceAccountPath),
  projectId: process.env.GCLOUD_PROJECT
});

const db = admin.firestore();

// --- Multi-User & Stability Configuration ---
const MAX_CONCURRENT_TASKS = 3; // Prevent VPS overload
let activeTasks = 0;
const taskQueue = [];

console.log(`🚀 OpenClaw Runner started (Concurrency Limit: ${MAX_CONCURRENT_TASKS})`);

/**
 * Helper: Run task with concurrency control
 */
async function enqueueTask(collectionName, taskId, task) {
  return new Promise((resolve, reject) => {
    taskQueue.push({ collectionName, taskId, task, resolve, reject });
    processQueue();
  });
}

async function processQueue() {
  if (activeTasks >= MAX_CONCURRENT_TASKS || taskQueue.length === 0) return;

  const { collectionName, taskId, task, resolve, reject } = taskQueue.shift();
  activeTasks++;

  try {
    await processTask(collectionName, taskId, task);
    resolve();
  } catch (err) {
    reject(err);
  } finally {
    activeTasks--;
    processQueue();
  }
}

/**
 * Watch for new enqueued tasks (Public)
 */
db.collection(COLLECTIONS.TASKS).where('status', '==', 'enqueued').onSnapshot(snapshot => {
  snapshot.docChanges().forEach(async (change) => {
    if (change.type === 'added') {
      const task = change.doc.data();
      const taskId = change.doc.id;
      console.log(`[Public Task ${taskId}] Enqueued: "${task.title || 'Untitled Operation'}"`);
      enqueueTask(COLLECTIONS.TASKS, taskId, task).catch(error => {
        console.error(`[Public Task ${taskId}] Execution failed:`, error);
      });
    }
  });
});

/**
 * Watch for new enqueued tasks (Silent)
 */
db.collection(COLLECTIONS.SILENT_TASKS).where('status', '==', 'enqueued').onSnapshot(snapshot => {
  snapshot.docChanges().forEach(async (change) => {
    if (change.type === 'added') {
      const task = change.doc.data();
      const taskId = change.doc.id;
      console.log(`[Silent Task ${taskId}] Enqueued: "${task.title || 'Untitled Operation'}"`);
      enqueueTask(COLLECTIONS.SILENT_TASKS, taskId, task).catch(error => {
        console.error(`[Silent Task ${taskId}] Execution failed:`, error);
      });
    }
  });
});

/**
 * Main Task Processing Logic
 */
async function processTask(collectionName, taskId, task) {
  const { ownerId, agentId, objective, title, description } = task;
  let agentReportedError = false;

  let message = objective || title || "No objective provided";
  if (description) {
    message += `\n\nContext/Description: ${description}`;
  }

  // 1. Mark as in-progress immediately to "lock" it
  await updateTaskStatus(collectionName, taskId, 'in-progress', { startTime: admin.firestore.FieldValue.serverTimestamp() });

  // 2. Fetch Agent Settings (API Keys, etc.)
  const settingsPath = getUserAgentSettingsPath(ownerId);
  const settingsDoc = await db.collection(settingsPath).doc(agentId).get();
  const settings = settingsDoc.exists ? settingsDoc.data() : {};
  console.log(`[${taskId}] Owner ID: ${ownerId}`);

  // 2.1 Fetch Global User Authorizations (OAuth Tokens)
  const authsPath = getUserAuthsPath(ownerId);
  const authsSnap = await db.collection(authsPath).get();
  const authorizations = {};
  authsSnap.forEach(doc => {
    const data = doc.data();
    if (data.credentials) {
      for (const [key, value] of Object.entries(data.credentials)) {
        authorizations[key] = value;
        authorizations[key.toUpperCase()] = value;
      }
    }
  });

  // Also uppercase settings just in case
  const finalSettings = {};
  for (const [key, value] of Object.entries(settings)) {
    finalSettings[key] = value;
    finalSettings[key.toUpperCase()] = value;
  }

  // 2.2 Fetch User's Global Review Token & Shared Parameters
  const userConfigPath = `artifacts/clwhq-001/userConfigs/${ownerId}`;
  const userConfigSnap = await db.doc(userConfigPath).get();
  const userConfig = userConfigSnap.exists ? userConfigSnap.data() : {};
  const globalReviewToken = userConfig.globalReviewToken || '';
  const sharedParameters = userConfig.sharedParameters || {};
  const companyId = userConfig.companyId || ownerId;

  console.log(`[Runner] Fetching config for ${ownerId} at ${userConfigPath}. Found: ${userConfigSnap.exists}`);
  console.log(`[Runner] GlobalReviewToken: ${globalReviewToken ? 'YES (len:' + globalReviewToken.length + ')' : 'NO'}`);

  for (const [key, value] of Object.entries(sharedParameters)) {
    authorizations[key] = value;
    authorizations[key.toUpperCase()] = value;
    authorizations[key.toUpperCase().replace(/-/g, '_')] = value;
  }

  // 2.3 Merge Task Metadata (Per-task overrides)
  if (task.metadata) {
    console.log(`[Runner] Found metadata in task: ${JSON.stringify(task.metadata)}`);
    for (const [key, value] of Object.entries(task.metadata)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        authorizations[key] = value;
        authorizations[key.toUpperCase()] = value;
        authorizations[key.toUpperCase().replace(/-/g, '_')] = value;
      }
    }
  }

  // 2.4 Fetch System-wide Global Variables
  const globalVarsRef = db.collection(COLLECTIONS.GLOBAL_VARS).doc('settings');
  const globalVarsSnap = await globalVarsRef.get();
  const globalVars = globalVarsSnap.exists ? globalVarsSnap.data() : {};

  // 2.5 Filter Environment Variables (Minimize prompt size & avoid pollution)
  const allowedEnvKeys = [
    'PATH', 'USER', 'SHELL', 'NODE_ENV', 'TERM',
    'GCLOUD_PROJECT', 'FIREBASE_SERVICE_ACCOUNT_PATH', 'CLAWFORCE_BACKEND_URL',
    'CDN_SERVER', 'CDN_USER', 'CDN_PORT', 'CDN_FOLDER', 'CDN_URL_PREFIX'
  ];

  const filteredEnv = {};
  for (const key of allowedEnvKeys) {
    if (process.env[key]) filteredEnv[key] = process.env[key];
  }

  // 2.6 Isolate HOME for multi-user safety
  const isolatedHome = path.join(__dirname, 'temp_homes', ownerId, taskId);
  fs.mkdirSync(isolatedHome, { recursive: true });
  console.log(`[${taskId}] Using isolated HOME: ${isolatedHome}`);

  const env = {
    ...filteredEnv,
    HOME: isolatedHome,
    ...finalSettings,
    ...authorizations,
    ...globalVars,
    USER_ID: ownerId,
    TOKEN: globalReviewToken,
    COMPANY_ID: companyId,
    CURRENT_TIME: new Date().toISOString(),
    OPENCLAW_TASK_ID: taskId,
    COLLECTION_NAME: collectionName,
    OPENCLAW_SKILLS_PATH: path.join(__dirname, '..', 'agents', 'skills'),
    CLAWFORCE_BACKEND_URL: process.env.CLAWFORCE_BACKEND_URL || 'https://dev-backend-clawforce.altovation.in'
  };

  console.log(`[Runner] TOKEN being injected: ${env.TOKEN ? 'YES' : 'NO'}`);

  let finalMessage = message;
  if (task.metadata) {
    finalMessage += `\n\n[SYSTEM_SIGNAL] Task Configuration: ${JSON.stringify(task.metadata)}`;
  }

  console.log(`[Runner] Spawning OpenClaw for agent: ${agentId}`);

  const clawProcess = spawn('openclaw', [
    'agent',
    '--agent', agentId,
    '--session-id', taskId,
    '--message', finalMessage,
    '--local'
  ], {
    env,
    shell: false // Use false for better security and no escaping issues
  });

  // 3.1 Send Context via STDIN
  const context = {
    context: {
      env: {
        ...finalSettings,
        ...authorizations,
        ...globalVars,
        USER_ID: ownerId,
        TOKEN: globalReviewToken,
        COMPANY_ID: companyId,
        CURRENT_TIME: env.CURRENT_TIME,
        OPENCLAW_TASK_ID: taskId,
        COLLECTION_NAME: collectionName
      }
    }
  };

  clawProcess.on('error', (err) => {
    console.error(`[Runner] Failed to start OpenClaw:`, err.message);
  });

  clawProcess.stdin.on('error', (err) => {
    console.error(`[Runner] Stdin error:`, err.message);
  });

  try {
    clawProcess.stdin.write(JSON.stringify(context) + "\n");
    clawProcess.stdin.end();
  } catch (err) {
    console.error(`[Runner] Error writing context to stdin:`, err.message);
  }

  // 4. Handle process errors
  clawProcess.on('error', (error) => {
    console.error(`[${taskId}] Failed to spawn OpenClaw:`, error);
    streamLog(collectionName, taskId, 'stderr', `Failed to spawn OpenClaw: ${error.message}`);
    updateTaskStatus(collectionName, taskId, 'failed', { error: error.message });
  });

  // 5. Stream Logs to Firestore
  clawProcess.stdout.on('data', (data) => {
    const output = data.toString();
    process.stdout.write(`[${taskId}] STDOUT: ${output}`);
    streamLog(collectionName, taskId, 'stdout', output);

    const lines = output.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          const json = JSON.parse(trimmed);
          const content = json.content || json.summary || json.message;

          // --- ICP Interception ---
          // The runner directly writes the ICP to Firestore using the admin SDK.
          // This bypasses the post-icp skill's credential chain entirely, which is
          // unreliable across VPS boundaries (OpenClaw may reload its own .env,
          // clobbering the per-user USER_ID/TOKEN the runner injected).
          if (json.type === 'icp' && json.content) {
            const icpContent = json.content.substring(0, 5000);
            console.log(`[${taskId}] ICP intercepted by runner. Writing directly to Firestore for owner: ${ownerId}`);
            db.collection('artifacts/clwhq-001/userConfigs').doc(ownerId).set(
              { icp: icpContent, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
              { merge: true }
            ).then(() => {
              console.log(`[${taskId}] ICP written to Firestore successfully for ${ownerId}.`);
            }).catch(err => {
              console.error(`[${taskId}] Failed to write ICP to Firestore:`, err.message);
            });
          }

          if (content && (json.type === 'comment' || json.status === 'success')) {
            addComment(collectionName, taskId, 'agent', content, agentId);
          }

          if (json.status === 'error') {
            agentReportedError = true;
            addComment(collectionName, taskId, 'agent', `⚠️ Error: ${content}`, agentId);
          }
        } catch (e) {}
      }
      if (trimmed.startsWith('[Comment]')) {
        const content = trimmed.replace('[Comment]', '').trim();
        addComment(collectionName, taskId, 'agent', content, agentId);
      }
    }
  });

  clawProcess.stderr.on('data', (data) => {
    const output = data.toString();
    process.stderr.write(`[${taskId}] STDERR: ${output}`);
    streamLog(collectionName, taskId, 'stderr', output);
  });

  // 6. Handle Exit
  clawProcess.on('close', async (code) => {
    console.log(`[${taskId}] Process exited with code ${code}`);
    const finalStatus = (code === 0 && !agentReportedError) ? 'completed' : 'failed';
    await updateTaskStatus(collectionName, taskId, finalStatus, {
      endTime: admin.firestore.FieldValue.serverTimestamp(),
      exitCode: code
    });
  });
}

/**
 * Helper to update task document
 */
async function updateTaskStatus(collectionName, taskId, status, extraData = {}) {
  await db.collection(collectionName).doc(taskId).update({
    status,
    ...extraData
  });
}

/**
 * Helper to add a comment entry
 */
async function addComment(collectionName, taskId, role, content, authorName = 'System') {
  try {
    await db.collection(collectionName).doc(taskId).collection('comments').add({
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      role,
      authorName,
      content
    });
  } catch (error) {
    console.error('Error writing comment to Firestore:', error);
  }
}

/**
 * Helper to add a log entry
 */
async function streamLog(collectionName, taskId, type, content) {
  try {
    await db.collection(collectionName).doc(taskId).collection('logs').add({
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      type,
      content
    });
  } catch (error) {
    console.error('Error writing log to Firestore:', error);
  }
}
