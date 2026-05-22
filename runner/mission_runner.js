/* global process */
import admin from 'firebase-admin';
import { spawn } from 'child_process';
import dotenv from 'dotenv';
import { COLLECTIONS, getUserAuthsPath } from './constants.js';

import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultServiceAccountPath = path.join(__dirname, 'service-account.json');
const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || defaultServiceAccountPath;

// Initialize Firebase Admin (only if not already initialized by another runner)
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccountPath),
    projectId: process.env.GCLOUD_PROJECT
  });
}

const db = admin.firestore();

// --- Multi-User & Stability Configuration ---
const MAX_CONCURRENT_MISSIONS = 2; // Missions are heavy, limit more strictly
let activeMissions = 0;
const missionQueue = [];

console.log(`🚀 OpenClaw Mission Runner started (Concurrency Limit: ${MAX_CONCURRENT_MISSIONS})`);

/**
 * Helper: Run mission with concurrency control
 */
async function enqueueMission(missionId, mission, mode = 'create-plan') {
  return new Promise((resolve, reject) => {
    missionQueue.push({ missionId, mission, mode, resolve, reject });
    processQueue();
  });
}

async function processQueue() {
  if (activeMissions >= MAX_CONCURRENT_MISSIONS || missionQueue.length === 0) return;

  const { missionId, mission, mode, resolve, reject } = missionQueue.shift();
  activeMissions++;

  try {
    await processMission(missionId, mission, mode);
    resolve();
  } catch (err) {
    reject(err);
  } finally {
    activeMissions--;
    processQueue();
  }
}

/**
 * Watch for new Planning missions
 */
const missionsQuery = db.collection(COLLECTIONS.MISSIONS).where('status', '==', 'Planning');

missionsQuery.onSnapshot(snapshot => {
  snapshot.docChanges().forEach(async (change) => {
    if (change.type === 'added') {
      const mission = change.doc.data();
      const missionId = change.doc.id;

      console.log(`[Mission ${missionId}] Enqueued in create-plan mode: "${mission.title || 'Untitled Mission'}" for tab: ${mission.tab_slug}`);
      enqueueMission(missionId, mission, 'create-plan').catch(error => {
        console.error(`[Mission ${missionId}] Execution in create-plan mode failed:`, error);
      });
    }
  });
});

/**
 * Watch for Approved missions to assign tasks
 */
const approvedMissionsQuery = db.collection(COLLECTIONS.MISSIONS).where('status', '==', 'Approved');

approvedMissionsQuery.onSnapshot(snapshot => {
  snapshot.docChanges().forEach(async (change) => {
    if (change.type === 'added' || change.type === 'modified') {
      const mission = change.doc.data();
      const missionId = change.doc.id;
      
      console.log(`[Mission ${missionId}] Approved. Transitioning to Assigning and enqueuing task assignment...`);
      
      try {
        // Optimistic state lock to prevent concurrent double-executions
        await updateMissionStatus(missionId, 'Assigning');
        
        enqueueMission(missionId, { ...mission, status: 'Assigning' }, 'assign-tasks').catch(error => {
          console.error(`[Mission ${missionId}] Task assignment process failed:`, error);
        });
      } catch (error) {
        console.error(`[Mission ${missionId}] Failed to lock status or enqueue task assignment:`, error);
        await updateMissionStatus(missionId, 'Failed', { error: error.message });
      }
    }
  });
});

/**
 * Main Mission Processing Logic
 */
async function processMission(missionId, mission, mode = 'create-plan') {
  const { ownerId, tab_slug, title } = mission;
  let agentReportedError = false;

  let message;
  if (mode === 'assign-tasks') {
    message = `Approved strategic plan:\n\n${mission.plan_doc || ''}`;
  } else {
    // If re-triggered from Waiting state, only send the user's reply.
    // OpenClaw maintains full session history so it already has all prior context.
    message = mission.userReply || title || "No objective provided";
  }

  // 1. Log start times and lock status correctly for both modes
  if (mode === 'create-plan') {
    await db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
      startTime: admin.firestore.FieldValue.serverTimestamp()
    });
  } else if (mode === 'assign-tasks') {
    // Ensure document state in Firestore is set to Assigning
    await db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
      status: 'Assigning',
      assignStartTime: admin.firestore.FieldValue.serverTimestamp()
    });
  }

  // 2. Fetch Global User Authorizations (OAuth Tokens)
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

  // 2.1 Fetch User's Global Review Token & Shared Parameters
  const userConfigPath = `artifacts/clwhq-001/userConfigs/${ownerId}`;
  const userConfigSnap = await db.doc(userConfigPath).get();
  const userConfig = userConfigSnap.exists ? userConfigSnap.data() : {};
  const globalReviewToken = userConfig.globalReviewToken || '';
  const sharedParameters = userConfig.sharedParameters || {};
  const companyId = userConfig.companyId || ownerId;

  console.log(`[Mission ${missionId}] Fetching config for ${ownerId} at ${userConfigPath}. Found: ${userConfigSnap.exists}`);
  console.log(`[Mission ${missionId}] GlobalReviewToken: ${globalReviewToken ? 'YES (len:' + globalReviewToken.length + ')' : 'NO'}`);

  for (const [key, value] of Object.entries(sharedParameters)) {
    authorizations[key] = value;
    authorizations[key.toUpperCase()] = value;
    authorizations[key.toUpperCase().replace(/-/g, '_')] = value;
  }

  // 2.2 Merge Mission Metadata (Per-mission overrides)
  if (mission.metadata) {
    console.log(`[Mission ${missionId}] Found metadata in mission: ${JSON.stringify(mission.metadata)}`);
    for (const [key, value] of Object.entries(mission.metadata)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        authorizations[key] = value;
        authorizations[key.toUpperCase()] = value;
        authorizations[key.toUpperCase().replace(/-/g, '_')] = value;
      }
    }
  }

  // 2.3 Fetch System-wide Global Variables
  const globalVarsRef = db.collection(COLLECTIONS.GLOBAL_VARS).doc('settings');
  const globalVarsSnap = await globalVarsRef.get();
  const globalVars = globalVarsSnap.exists ? globalVarsSnap.data() : {};

  // 2.4 Filter Environment Variables
  const allowedEnvKeys = [
    'PATH', 'USER', 'SHELL', 'NODE_ENV', 'TERM',
    'GCLOUD_PROJECT', 'FIREBASE_SERVICE_ACCOUNT_PATH', 'CLAWFORCE_BACKEND_URL',
    'CDN_SERVER', 'CDN_USER', 'CDN_PORT', 'CDN_FOLDER', 'CDN_URL_PREFIX'
  ];

  const filteredEnv = {};
  for (const key of allowedEnvKeys) {
    if (process.env[key]) filteredEnv[key] = process.env[key];
  }

  // 2.5 Isolate HOME for multi-user safety
  const isolatedHome = path.join(__dirname, 'temp_homes_missions', ownerId, missionId);
  fs.mkdirSync(isolatedHome, { recursive: true });
  console.log(`[Mission ${missionId}] Using isolated HOME: ${isolatedHome}`);

  // Create an isolated .openclaw directory structure to avoid openclaw's symlink traversal security checks
  const originalHome = process.env.HOME;
  if (originalHome) {
    const originalOpenClawDir = path.join(originalHome, '.openclaw');
    const isolatedOpenClawDir = path.join(isolatedHome, '.openclaw');

    if (fs.existsSync(originalOpenClawDir)) {
      try {
        // 1. Create a real .openclaw directory and a real approvals directory inside it
        fs.mkdirSync(isolatedOpenClawDir, { recursive: true });
        fs.mkdirSync(path.join(isolatedOpenClawDir, 'approvals'), { recursive: true });

        // 2. Process all entries in the original .openclaw directory
        const files = fs.readdirSync(originalOpenClawDir);
        for (const file of files) {
          const srcPath = path.join(originalOpenClawDir, file);
          const destPath = path.join(isolatedOpenClawDir, file);
          const stat = fs.statSync(srcPath);

          if (stat.isFile()) {
            // Copy configuration/JSON files (configs, credentials, etc.)
            fs.copyFileSync(srcPath, destPath);
          } else if (stat.isDirectory()) {
            // Symlink all subdirectories except 'approvals' to avoid symlink traversal checks in approvals path
            if (file !== 'approvals' && !fs.existsSync(destPath)) {
              fs.symlinkSync(srcPath, destPath, 'dir');
            }
          }
        }
        console.log(`[Mission ${missionId}] Successfully initialized isolated .openclaw directory with copy/symlink hybrid strategy.`);
      } catch (err) {
        console.error(`[Mission ${missionId}] Failed to initialize isolated .openclaw:`, err.message);
      }
    }
  }

  const env = {
    ...filteredEnv,
    HOME: isolatedHome,
    ...authorizations,
    ...globalVars,
    USER_ID: ownerId,
    TOKEN: globalReviewToken,
    COMPANY_ID: companyId,
    CURRENT_TIME: new Date().toISOString(),
    OPENCLAW_MISSION_ID: missionId,
    OPENCLAW_TASK_ID: missionId,
    COLLECTION_NAME: COLLECTIONS.MISSIONS,
    OPENCLAW_SKILLS_PATH: path.join(__dirname, '..', 'agents', 'skills'),
    CLAWFORCE_BACKEND_URL: process.env.CLAWFORCE_BACKEND_URL || 'https://dev-backend-clawforce.altovation.in',
    MODE: mode,
    mode: mode,
    PLAN_DOC: mission.plan_doc || '',
    plan_doc: mission.plan_doc || ''
  };

  console.log(`[Mission ${missionId}] TOKEN being injected: ${env.TOKEN ? 'YES' : 'NO'}`);

  let finalMessage = message;
  if (mission.metadata) {
    finalMessage += `\n\n[SYSTEM_SIGNAL] Mission Configuration: ${JSON.stringify(mission.metadata)}`;
  }

  console.log(`[Mission ${missionId}] Spawning OpenClaw in ${mode} mode for tab: ${tab_slug}`);

  const clawProcess = spawn('openclaw', [
    'agent',
    '--agent', tab_slug,
    '--session-id', missionId,
    '--message', finalMessage,
    '--local'
  ], {
    env,
    shell: false
  });

  // 3.1 Send Context via STDIN
  const context = {
    context: {
      env: {
        ...authorizations,
        ...globalVars,
        USER_ID: ownerId,
        TOKEN: globalReviewToken,
        COMPANY_ID: companyId,
        CURRENT_TIME: env.CURRENT_TIME,
        OPENCLAW_MISSION_ID: missionId,
        OPENCLAW_TASK_ID: missionId,
        COLLECTION_NAME: COLLECTIONS.MISSIONS,
        MODE: mode,
        mode: mode,
        PLAN_DOC: mission.plan_doc || '',
        plan_doc: mission.plan_doc || ''
      }
    }
  };

  clawProcess.on('error', (err) => {
    console.error(`[Mission ${missionId}] Failed to start OpenClaw:`, err.message);
  });

  clawProcess.stdin.on('error', (err) => {
    console.error(`[Mission ${missionId}] Stdin error:`, err.message);
  });

  try {
    clawProcess.stdin.write(JSON.stringify(context) + "\n");
    clawProcess.stdin.end();
  } catch (err) {
    console.error(`[Mission ${missionId}] Error writing context to stdin:`, err.message);
  }

  // 4. Handle process errors
  clawProcess.on('error', (error) => {
    console.error(`[Mission ${missionId}] Failed to spawn OpenClaw:`, error);
    streamLog(missionId, 'stderr', `Failed to spawn OpenClaw: ${error.message}`);
    streamComment(missionId, 'agent', `⚠️ Failed to start mission: ${error.message}`);
    updateMissionStatus(missionId, 'Failed', { error: error.message });
  });

  // 5. Stream Logs to Firestore
  clawProcess.stdout.on('data', (data) => {
    const output = data.toString();
    process.stdout.write(`[Mission ${missionId}] STDOUT: ${output}`);
    streamLog(missionId, 'stdout', output);

    const lines = output.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();

      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          const json = JSON.parse(trimmed);
          const content = json.content || json.summary || json.message;
          const planDoc = json.plan_doc;

          // Plan submitted
          if (planDoc) {
             console.log(`[Mission ${missionId}] Plan generated.`);
             db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
                plan_doc: planDoc,
                status: mission.approvePlanBeforeLaunch ? 'WaitingApproval' : 'Approved'
             });
          }

          // Agent comment / informational update
          if (json.type === 'comment' && content) {
            console.log(`[Mission ${missionId}] Agent comment: ${content}`);
            streamComment(missionId, 'agent', content);
          }

          // Agent needs human input
          if (json.status === 'waiting' && content) {
            console.log(`[Mission ${missionId}] Agent is waiting for human input: ${content}`);
            streamComment(missionId, 'agent', content);
            db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
              status: 'Waiting',
              waitingMessage: content,
              updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
          }

          // Terminal error
          if (json.status === 'error') {
            console.log(`[Mission ${missionId}] Error: ${content}`);
            streamComment(missionId, 'agent', content);
            agentReportedError = true;
          }
        } catch {
          // Ignore invalid JSON lines from stdout
        }
      }
    }
  });

  clawProcess.stderr.on('data', (data) => {
    const output = data.toString();
    process.stderr.write(`[Mission ${missionId}] STDERR: ${output}`);
    streamLog(missionId, 'stderr', output);
  });

  // 6. Handle Exit
  clawProcess.on('close', async (code) => {
    console.log(`[Mission ${missionId}] Process (${mode}) exited with code ${code}`);
    const docSnap = await db.collection(COLLECTIONS.MISSIONS).doc(missionId).get();
    if (!docSnap.exists) return;
    const currentStatus = docSnap.data().status;
    
    if (mode === 'create-plan') {
      if (currentStatus === 'Planning') {
        const finalStatus = (code === 0 && !agentReportedError) ? 'WaitingApproval' : 'Failed';
        if (finalStatus === 'Failed' && !agentReportedError) {
          streamComment(missionId, 'agent', `❌ Strategic plan generation failed (Exit Code: ${code}). Please check the logs for details.`);
        }
        await updateMissionStatus(missionId, finalStatus, {
            endTime: admin.firestore.FieldValue.serverTimestamp(),
            exitCode: code
        });
      }
    } else if (mode === 'assign-tasks') {
      if (currentStatus === 'Assigning') {
        const finalStatus = (code === 0 && !agentReportedError) ? 'In-Progress' : 'Failed';
        if (finalStatus === 'Failed' && !agentReportedError) {
          streamComment(missionId, 'agent', `❌ Strategic task assignment failed (Exit Code: ${code}). Please check the logs for details.`);
        }
        await updateMissionStatus(missionId, finalStatus, {
            endTime: admin.firestore.FieldValue.serverTimestamp(),
            exitCode: code
        });
      }
    }
  });
}

/**
 * Helper to update mission document
 */
async function updateMissionStatus(missionId, status, extraData = {}) {
  await db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
    status,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    ...extraData
  });
}

/**
 * Helper to add a log entry to the logs sub-collection
 */
async function streamLog(missionId, type, content) {
  try {
    await db.collection(COLLECTIONS.MISSIONS).doc(missionId).collection('logs').add({
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      type,
      content
    });
  } catch (error) {
    console.error('Error writing log to Firestore:', error);
  }
}

/**
 * Helper to add an agent comment to the comments sub-collection
 */
async function streamComment(missionId, role, content) {
  try {
    await db.collection(COLLECTIONS.MISSIONS).doc(missionId).collection('comments').add({
      role,
      authorName: 'Agent',
      content,
      timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
  } catch (error) {
    console.error('Error writing comment to Firestore:', error);
  }
}
