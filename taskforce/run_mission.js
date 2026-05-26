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

// Initialize Firebase Admin (if not already initialized)
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccountPath),
    projectId: process.env.GCLOUD_PROJECT
  });
}

const db = admin.firestore();

// Concurrency control for running proxy missions
const MAX_CONCURRENT_MISSIONS = 2;
let activeMissions = 0;
const missionQueue = [];

console.log(`🚀 Taskforce Native Mission Runner started (Concurrency Limit: ${MAX_CONCURRENT_MISSIONS})`);

/**
 * Enqueue mission with concurrency control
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

      console.log(`[Mission ${missionId}] Enqueued in create-plan mode: "${mission.title || 'Untitled Mission'}" for agent: ${mission.tab_slug}`);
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
 * Main Process Mission Logic
 */
async function processMission(missionId, mission, mode = 'create-plan') {
  const { ownerId, tab_slug, title } = mission;
  let agentReportedError = false;
  let planGenerated = false;
  let accumulatedStdout = '';

  let message;
  if (mode === 'assign-tasks') {
    message = `Approved strategic plan:\n\n${mission.plan_doc || ''}`;
  } else {
    message = mission.userReply || title || "No objective provided";
  }

  // Fetch previous comments/chat history for clarification context
  try {
    const commentsSnap = await db.collection(COLLECTIONS.MISSIONS).doc(missionId).collection('comments').orderBy('timestamp', 'asc').get();
    if (commentsSnap.size > 0) {
      let chatHistory = "\n\n### 💬 Communication & Clarification History";
      commentsSnap.forEach(doc => {
        const comment = doc.data();
        const author = comment.authorName || (comment.role === 'user' ? 'Operator' : 'Agent');
        chatHistory += `\n- **${author} (${comment.role})**: ${comment.content}`;
      });
      message += chatHistory;
    }
  } catch (err) {
    console.error(`[Mission ${missionId}] Failed to fetch comments:`, err.message);
  }

  // 1. Log start times and lock status in Firestore
  if (mode === 'create-plan') {
    await db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
      startTime: admin.firestore.FieldValue.serverTimestamp()
    });
  } else if (mode === 'assign-tasks') {
    await db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
      status: 'Assigning',
      assignStartTime: admin.firestore.FieldValue.serverTimestamp()
    });
  }

  // 2. Fetch User authorizations (OAuth Tokens)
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

  // 2.1 Fetch User's Global config & review tokens
  const userConfigPath = `artifacts/clwhq-001/userConfigs/${ownerId}`;
  const userConfigSnap = await db.doc(userConfigPath).get();
  const userConfig = userConfigSnap.exists ? userConfigSnap.data() : {};
  const globalReviewToken = userConfig.globalReviewToken || '';
  const sharedParameters = userConfig.sharedParameters || {};
  const companyId = userConfig.companyId || ownerId;

  console.log(`[Mission ${missionId}] Fetching config for ${ownerId} at ${userConfigPath}. Found: ${userConfigSnap.exists}`);

  for (const [key, value] of Object.entries(sharedParameters)) {
    authorizations[key] = value;
    authorizations[key.toUpperCase()] = value;
    authorizations[key.toUpperCase().replace(/-/g, '_')] = value;
  }

  // Merge Mission Metadata overrides
  if (mission.metadata) {
    console.log(`[Mission ${missionId}] Found metadata: ${JSON.stringify(mission.metadata)}`);
    for (const [key, value] of Object.entries(mission.metadata)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        authorizations[key] = value;
        authorizations[key.toUpperCase()] = value;
        authorizations[key.toUpperCase().replace(/-/g, '_')] = value;
      }
    }
  }

  // Fetch System global settings
  const globalVarsRef = db.collection(COLLECTIONS.GLOBAL_VARS).doc('settings');
  const globalVarsSnap = await globalVarsRef.get();
  const globalVars = globalVarsSnap.exists ? globalVarsSnap.data() : {};

  // Inject system environments
  const allowedEnvKeys = [
    'PATH', 'USER', 'SHELL', 'NODE_ENV', 'TERM',
    'GCLOUD_PROJECT', 'FIREBASE_SERVICE_ACCOUNT_PATH', 'CLAWFORCE_BACKEND_URL',
    'GEMINI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'NVIDEA_API_KEY'
  ];

  const env = {};
  for (const key of allowedEnvKeys) {
    if (process.env[key]) env[key] = process.env[key];
  }

  // Merge authorizations and configs into environment
  Object.assign(env, authorizations, globalVars, {
    USER_ID: ownerId,
    AGENT_ID: tab_slug,
    TOKEN: globalReviewToken,
    COMPANY_ID: companyId,
    CURRENT_TIME: new Date().toISOString(),
    OPENCLAW_MISSION_ID: missionId,
    OPENCLAW_TASK_ID: missionId,
    COLLECTION_NAME: COLLECTIONS.MISSIONS,
    CLAWFORCE_BACKEND_URL: process.env.CLAWFORCE_BACKEND_URL || 'https://dev-backend-clawforce.altovation.in',
    MODE: mode,
    mode: mode,
    PLAN_DOC: mission.plan_doc || '',
    plan_doc: mission.plan_doc || '',
    TARGET_FACEBOOK_PAGE: userConfig.targetFacebookPage || '',
    TARGET_INSTAGRAM_PAGE: userConfig.targetInstagramPage || '',
    TARGET_LINKEDIN_PAGE: userConfig.targetLinkedInPage || '',
    TARGET_META_AD_ACCOUNT: userConfig.targetMetaAdAccount || ''
  });

  let finalMessage = message;
  if (mission.metadata) {
    finalMessage += `\n\n[SYSTEM_SIGNAL] Mission Configuration: ${JSON.stringify(mission.metadata)}`;
  }

  console.log(`[Mission ${missionId}] Spawning native taskforce runner in ${mode} mode for agent: ${tab_slug}`);

  // Spawn Taskforce Executor Subprocess
  const executorPath = path.join(__dirname, 'run.js');
  const clawProcess = spawn('node', [
    executorPath,
    tab_slug,
    missionId,
    finalMessage
  ], {
    env,
    shell: false
  });

  clawProcess.on('error', (err) => {
    console.error(`[Mission ${missionId}] Failed to start Taskforce runner:`, err.message);
  });

  // Intercept STDOUT logs and json reports
  clawProcess.stdout.on('data', (data) => {
    const output = data.toString();
    process.stdout.write(`[Mission ${missionId}] STDOUT: ${output}`);
    streamLog(missionId, 'stdout', output);

    accumulatedStdout += output;

    const lines = output.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();

      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          const json = JSON.parse(trimmed);
          const content = json.content || json.summary || json.message;
          const planDoc = json.plan_doc;

          // Plan submitted successfully
          if (planDoc) {
             console.log(`[Mission ${missionId}] Plan generated.`);
             planGenerated = true;
             db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
                plan_doc: planDoc,
                status: mission.approvePlanBeforeLaunch ? 'WaitingApproval' : 'Approved'
             });
          }

          // Agent streams updates / comments
          if (json.type === 'comment' && content) {
            console.log(`[Mission ${missionId}] Agent comment: ${content}`);
            streamComment(missionId, 'agent', content);
          }

          // Agent needs human feedback
          if (json.status === 'waiting' && content) {
            console.log(`[Mission ${missionId}] Agent waiting for human input: ${content}`);
            streamComment(missionId, 'agent', content);
            db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
              status: 'Waiting',
              waitingMessage: content,
              updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
          }

          // Terminal error reported by agent loop
          if (json.status === 'error') {
            console.log(`[Mission ${missionId}] Error reported: ${content}`);
            streamComment(missionId, 'agent', content);
            agentReportedError = true;
          }
        } catch {
          // Ignore non-json stdout lines
        }
      }
    }
  });

  clawProcess.stderr.on('data', (data) => {
    const output = data.toString();
    process.stderr.write(`[Mission ${missionId}] STDERR: ${output}`);
    streamLog(missionId, 'stderr', output);
  });

  // Handle Process Exit
  clawProcess.on('close', async (code) => {
    console.log(`[Mission ${missionId}] Taskforce Process (${mode}) exited with code ${code}`);
    const docSnap = await db.collection(COLLECTIONS.MISSIONS).doc(missionId).get();
    if (!docSnap.exists) return;
    const currentStatus = docSnap.data().status;
    
    if (mode === 'create-plan') {
      if (currentStatus === 'Planning') {
        
        // --- PREMIUM SELF-HEALING FALLBACK ---
        // If the skill invocation failed or didn't run, but the agent output the plan
        // to stdout anyway, we parse it directly out of the accumulated STDOUT!
        if (!planGenerated) {
          const planMarker = '# 🎯 Strategic Deployment Plan:';
          const planIndex = accumulatedStdout.indexOf(planMarker);
          if (planIndex !== -1) {
            let extractedPlan = accumulatedStdout.substring(planIndex);
            
            // Clean up any trailing JSON reporting blocks or subprocess logs
            const lines = extractedPlan.split('\n');
            const cleanPlanLines = [];
            for (const line of lines) {
              const trimmed = line.trim();
              if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                break;
              }
              if (trimmed.startsWith('[Agent Call]') || trimmed.startsWith('[Skill')) {
                continue;
              }
              cleanPlanLines.push(line);
            }
            
            const cleanPlan = cleanPlanLines.join('\n').trim();
            if (cleanPlan.length > 100) {
              console.log(`[Mission ${missionId}] [Self-Healing] Successfully extracted strategic plan from stdout fallback.`);
              planGenerated = true;
              
              await db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
                plan_doc: cleanPlan,
                status: mission.approvePlanBeforeLaunch ? 'WaitingApproval' : 'Approved'
              });
              streamComment(missionId, 'agent', `✅ Strategic plan parsed and uploaded successfully via fallback wrapper.`);
            }
          }
        }

        const finalStatus = (code === 0 && !agentReportedError && planGenerated) ? 'WaitingApproval' : 'Failed';
        if (finalStatus === 'Failed' && !agentReportedError) {
          const failReason = !planGenerated 
            ? "Strategic plan was not generated/submitted by the agent." 
            : `Strategic plan generation failed (Exit Code: ${code}).`;
          streamComment(missionId, 'agent', `❌ ${failReason} Please check the logs for details.`);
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
 * Helper to update mission doc
 */
async function updateMissionStatus(missionId, status, extraData = {}) {
  await db.collection(COLLECTIONS.MISSIONS).doc(missionId).update({
    status,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    ...extraData
  });
}

/**
 * Stream structured logs to sub-collection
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
 * Stream agent comments to sub-collection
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
