/* global process */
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

// Initialize Firebase Admin (if not already initialized)
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccountPath),
    projectId: process.env.GCLOUD_PROJECT
  });
}

const db = admin.firestore();

// --- Concurrency control for running proxy tasks ---
const MAX_CONCURRENT_TASKS = 3;
let activeTasks = 0;
const taskQueue = [];

console.log(`🚀 Taskforce Native Task Listener started (Concurrency Limit: ${MAX_CONCURRENT_TASKS})`);

/**
 * Enqueue task with concurrency control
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
  let agentReportedWaiting = false;

  let message = objective || title || "No objective provided";
  if (description) {
    message += `\n\nContext/Description: ${description}`;
  }
  if (task.mediaUrl) {
    message += `\n\nMedia URL: ${task.mediaUrl}`;
  }

  // Fetch previous comments/chat history for clarification context
  try {
    const commentsSnap = await db.collection(collectionName).doc(taskId).collection('comments').orderBy('timestamp', 'asc').get();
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
    console.error(`[${taskId}] Failed to fetch comments:`, err.message);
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
  const userConfigPath = getUserConfigPath(ownerId);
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
    'CDN_SERVER', 'CDN_USER', 'CDN_PORT', 'CDN_FOLDER', 'CDN_URL_PREFIX',
    'CDN_PASSWORD', 'CDN_PASSWWORD',
    'GEMINI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'NVIDEA_API_KEY'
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
    AGENT_ID: agentId,
    TOKEN: globalReviewToken,
    COMPANY_ID: companyId,
    CURRENT_TIME: new Date().toISOString(),
    OPENCLAW_TASK_ID: taskId,
    COLLECTION_NAME: collectionName,
    CLAWFORCE_BACKEND_URL: process.env.CLAWFORCE_BACKEND_URL || 'https://dev-backend-clawforce.altovation.in',
    TARGET_FACEBOOK_PAGE: userConfig.targetFacebookPage || '',
    TARGET_INSTAGRAM_PAGE: userConfig.targetInstagramPage || '',
    TARGET_LINKEDIN_PAGE: userConfig.targetLinkedInPage || ''
  };

  console.log(`[Runner] TOKEN being injected: ${env.TOKEN ? 'YES' : 'NO'}`);

  // Fetch Parent Mission Context to give stateless agents the big-picture objective
  let parentMissionDoc = null;
  const parentMissionId = task.missionId || task.metadata?.parent_mission_id;
  if (parentMissionId) {
    try {
      const parentMissionSnap = await db.collection(COLLECTIONS.MISSIONS).doc(parentMissionId).get();
      if (parentMissionSnap.exists) {
        parentMissionDoc = parentMissionSnap.data();
        console.log(`[Runner] [${taskId}] Successfully fetched parent mission context: "${parentMissionDoc.title}"`);
      }
    } catch (e) {
      console.error(`[Runner] [${taskId}] Failed to fetch parent mission ${parentMissionId}:`, e.message);
    }
  }

  let finalMessage = message;
  
  if (parentMissionDoc) {
    finalMessage += `\n\n### 🎯 Parent Campaign Context\n- **Campaign Goal / User Objective**: ${parentMissionDoc.title || 'N/A'}\n- **Campaign Plan Summary**: ${parentMissionDoc.description || 'N/A'}`;
  }

  // Inject Brand and Target Audience Context
  let brandContext = '';
  if (userConfig.companyInfo) {
    brandContext += `\n- **Company & Brand Profile**:\n${userConfig.companyInfo}\n`;
  }
  if (userConfig.brandInfo) {
    brandContext += `\n- **Brand Voice & Posting Guidelines**:\n${userConfig.brandInfo}\n`;
  }
  if (userConfig.icp) {
    brandContext += `\n- **Target Audience Profile (ICP)**:\n${userConfig.icp}\n`;
  }

  if (brandContext) {
    finalMessage += `\n\n---\n## 📋 Global Brand & Strategy Context\nUse the following company strategy and guidelines to draft and schedule posts. Ensure your posts are creative, custom, highly tailored to the specific target audience, and aligned with the brand's guidelines. Never post placeholders, titles, or raw task descriptions as the copy. Write real, engaging marketing copy that directly addresses the objective:\n${brandContext}`;
  }

  if (task.metadata) {
    finalMessage += `\n\n[SYSTEM_SIGNAL] Task Configuration: ${JSON.stringify(task.metadata)}`;
  }

  console.log(`[Runner] Spawning Native Taskforce Executor for agent: ${agentId}`);

  const runnerScript = path.join(__dirname, 'run.js');
  const clawProcess = spawn('node', [
    runnerScript,
    agentId,
    taskId,
    finalMessage
  ], {
    env,
    shell: false
  });

  clawProcess.on('error', (err) => {
    console.error(`[Runner] Failed to start Taskforce Executor:`, err.message);
  });

  // 4. Handle process errors
  clawProcess.on('error', (error) => {
    console.error(`[${taskId}] Failed to spawn Taskforce process:`, error);
    streamLog(collectionName, taskId, 'stderr', `Failed to spawn Taskforce: ${error.message}`);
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

          // --- Campaign Data Interception (meta-ad-manager) ---
          if (json.type === 'campaign_data' && json.content && typeof json.content === 'object') {
            console.log(`[${taskId}] Campaign data intercepted. Persisting structured campaign metadata to task document.`);
            db.collection(collectionName).doc(taskId).update({
              campaignData: json.content,
              updatedAt: admin.firestore.FieldValue.serverTimestamp()
            }).then(() => {
              console.log(`[${taskId}] Campaign data written to Firestore successfully.`);
            }).catch(err => {
              console.error(`[${taskId}] Failed to write campaign data to Firestore:`, err.message);
            });
          }

          // --- Token Usage Interception ---
          if (json.type === 'token_usage' && json.usage) {
            console.log(`[${taskId}] Token usage intercepted by runner. Saving to task document:`, JSON.stringify(json.usage));
            updateTaskStatus(collectionName, taskId, 'completed', {
              tokenUsage: json.usage
            }).catch(err => {
              console.error(`[${taskId}] Failed to save token usage to task document:`, err.message);
            });

            // Persistent Aggregation: Increment total token metrics per user per day
            try {
              const todayStr = new Date().toISOString().split('T')[0];
              const metricsRef = db.collection('artifacts/clwhq-001/public/data/token_metrics').doc(`${ownerId}_${todayStr}`);
              metricsRef.set({
                userId: ownerId,
                dateStr: todayStr,
                date: admin.firestore.FieldValue.serverTimestamp(),
                promptTokens: admin.firestore.FieldValue.increment(json.usage.prompt_tokens || 0),
                completionTokens: admin.firestore.FieldValue.increment(json.usage.completion_tokens || 0),
                totalTokens: admin.firestore.FieldValue.increment(json.usage.total_tokens || 0),
                taskCount: admin.firestore.FieldValue.increment(1)
              }, { merge: true }).then(() => {
                console.log(`[${taskId}] Persistent daily metrics incremented for ${ownerId} on ${todayStr}`);
              }).catch(err => {
                console.error(`[${taskId}] Failed to increment persistent metrics:`, err.message);
              });
            } catch (err) {
              console.error(`[${taskId}] Persistent metrics block failed:`, err.message);
            }
          }

          if (content && (json.type === 'comment' || json.status === 'success')) {
            addComment(collectionName, taskId, 'agent', content, agentId);
          }

          if (json.status === 'waiting' && content) {
            console.log(`[${taskId}] Agent reported waiting for input: ${content}`);
            agentReportedWaiting = true;
            addComment(collectionName, taskId, 'agent', content, agentId);
            updateTaskStatus(collectionName, taskId, 'waiting', {
              waitingMessage: content,
              updatedAt: admin.firestore.FieldValue.serverTimestamp()
            }).catch(err => {
              console.error(`[${taskId}] Failed to update status to waiting:`, err.message);
            });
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
    if (agentReportedWaiting) {
      await updateTaskStatus(collectionName, taskId, 'waiting', {
        endTime: admin.firestore.FieldValue.serverTimestamp(),
        exitCode: code
      });
    } else {
      const finalStatus = (code === 0 && !agentReportedError) ? 'completed' : 'failed';
      await updateTaskStatus(collectionName, taskId, finalStatus, {
        endTime: admin.firestore.FieldValue.serverTimestamp(),
        exitCode: code
      });
    }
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
