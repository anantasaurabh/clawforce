import express from 'express';
import cors from 'cors';
import axios from 'axios';
import dotenv from 'dotenv';
import admin from 'firebase-admin';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { COLLECTIONS, getUserConfigPath, getUserAuthsPath } from './constants.js';
import { PROVIDERS, PERFORMANCE } from './providers/index.js';
import { aggregateMissionAnalytics } from './mission_analytics.js';
import multer from 'multer';
import { Client as SSHClient } from 'ssh2';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Initialize Firebase Admin
const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './service-account.json';
admin.initializeApp({
  credential: admin.credential.cert(serviceAccountPath),
  projectId: process.env.GCLOUD_PROJECT
});

const db = admin.firestore();

/**
 * Helper: Verify Task and Get OwnerId
 * Resolves the ownerId from a taskId and collectionName.
 * Throws error if task not found or not active.
 */
const verifyTaskAndGetOwner = async (taskId, collectionName) => {
  if (!taskId) throw new Error('Missing taskId');
  
  const collection = collectionName || 'artifacts/clwhq-001/public/data/silent_tasks';
  const taskRef = db.collection(collection).doc(taskId);
  const taskSnap = await taskRef.get();

  if (!taskSnap.exists) {
    throw new Error(`Task ${taskId} not found in ${collection}`);
  }

  const taskData = taskSnap.data();
  const ownerId = taskData.ownerId;

  if (!ownerId) {
    throw new Error('Task has no ownerId');
  }

  // Security check: Only allow active tasks to perform actions
  if (taskData.status !== 'in-progress' && taskData.status !== 'enqueued') {
    throw new Error(`Task ${taskId} is in status '${taskData.status}', not active. Rejected.`);
  }

  return ownerId;
};


/**
 * Generic OAuth Initialization Endpoint
 * Redirects user to the provider's consent screen.
 */
app.get('/auth/:provider', (req, res) => {
  const { provider } = req.params;
  const { state } = req.query;

  const providerConfig = PROVIDERS[provider];
  if (!providerConfig) {
    return res.status(404).send(`Provider ${provider} not supported`);
  }

  const backendBase = process.env.BACKEND_URL || 'https://dev-backend-clawforce.altovation.in';
  const redirect_uri = `${backendBase}/auth/${provider}/callback`;
  const clientId = process.env[providerConfig.clientIdEnv];

  if (!clientId) {
    return res.status(500).send(`Server is missing client ID for ${provider}`);
  }

  const authUrl = new URL(providerConfig.authUrl);
  authUrl.searchParams.append('response_type', 'code');
  authUrl.searchParams.append('client_id', clientId);
  authUrl.searchParams.append('redirect_uri', redirect_uri);
  authUrl.searchParams.append('state', state || '');
  if (providerConfig.scopes) {
    authUrl.searchParams.append('scope', providerConfig.scopes);
  }

  res.redirect(authUrl.toString());
});

/**
 * Generic OAuth Callback Handler
 * Supports any provider defined in providers.js
 */
app.get('/auth/:provider/callback', async (req, res) => {
  const { provider } = req.params;
  const { code, state, error, error_description, error_message, error_code } = req.query;

  const localProviderLogic = PROVIDERS[provider] || {};

  // Helper to decode state safely
  const getContext = (stateStr) => {
    try {
      return stateStr ? JSON.parse(Buffer.from(stateStr, 'base64').toString()) : {};
    } catch {
      return {};
    }
  };

  const { userId, agentId, redirectUrl } = getContext(state);
  
  const hqBase = process.env.HQ_FRONTEND_URL || 'https://hq-clawforce.altovation.in';
  
  let redirectBase = redirectUrl || (
    (agentId && agentId !== 'settings') 
      ? `${hqBase}/agent/${agentId}` 
      : `${hqBase}/settings`
  );

  const actualError = error || error_message || error_code;
  const actualErrorDesc = error_description || error_message || `Auth error code ${error_code}`;

  if (actualError) {
    console.error(`[${provider}] Auth Error:`, actualError, actualErrorDesc);
    return res.redirect(`${redirectBase}?auth_status=error&message=${encodeURIComponent(actualErrorDesc)}`);
  }

  if (!code || !state) {
    return res.redirect(`${redirectBase}?auth_status=error&message=${encodeURIComponent('Missing code or state from provider')}`);
  }

  try {
    if (!userId || !agentId) {
      throw new Error('Invalid state parameters');
    }

    if (!localProviderLogic.tokenUrl) {
      return res.status(404).send(`Provider ${provider} not supported`);
    }

    const clientId = process.env[localProviderLogic.clientIdEnv];
    const clientSecret = process.env[localProviderLogic.clientSecretEnv];

    if (!clientId || !clientSecret) {
      throw new Error(`Server is missing credentials for ${provider}`);
    }

    // 2. Exchange Code for Access Token
    const backendBase = process.env.BACKEND_URL || 'https://dev-backend-clawforce.altovation.in';
    const redirect_uri = `${backendBase}/auth/${provider}/callback`;

    const tokenResponse = await axios.post(localProviderLogic.tokenUrl, null, {
      params: {
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri,
      },
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    });

    // 3. Update User's Global Authorizations in Firestore
    let credentials = localProviderLogic.fieldMap 
      ? localProviderLogic.fieldMap(tokenResponse.data)
      : { 
          access_token: tokenResponse.data.access_token, 
          [`${provider}_expires_at`]: Date.now() + (tokenResponse.data.expires_in * 1000),
          token_expires_at: Date.now() + (tokenResponse.data.expires_in * 1000)
        };
    
    // Optional additional fetch (e.g. for LinkedIn URN)
    if (localProviderLogic.postAuthFetch) {
      try {
        console.log(`[OAuth] Executing postAuthFetch for ${provider}`);
        const extraData = await localProviderLogic.postAuthFetch(tokenResponse.data.access_token, axios);
        credentials = { ...credentials, ...extraData };
      } catch (postErr) {
        console.error(`[OAuth] postAuthFetch failed for ${provider}:`, postErr.message);
        // We continue anyway so we don't lose the token itself
      }
    }

    const authPath = getUserAuthsPath(userId);
    const authRef = db.collection(authPath).doc(provider);

    await authRef.set({
      credentials,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      authMetadata: {
        provider,
        lastAuth: Date.now()
      }
    }, { merge: true });

    console.log(`[OAuth] Successfully authorized ${provider} for user ${userId}, agent ${agentId}`);

    // 4. Redirect user back to HQ
    res.redirect(`${redirectBase}?auth_status=success&provider=${provider}`);

  } catch (err) {
    console.error(`[OAuth] Exchange Failure:`, err.response?.data || err.message);
    const errorMsg = err.response?.data?.error_description || err.message || 'Token exchange failed';
    res.redirect(`${redirectBase}?auth_status=error&message=${encodeURIComponent(errorMsg)}`);
  }
});


/**
 * Helper to normalize agentId from URL (e.g. 'linkedin' -> 'linkedin-manager')
 */
const normalizeAgentId = (id) => {
  const map = {
    'linkedin': 'linkedin-manager',
    'facebook': 'facebook-manager',
    'instagram': 'instagram-manager',
    'email': 'email-manager'
  };
  return map[id] || id;
};

/**
 * Token Validation Middleware
 */
const validateReviewToken = async (req, res, next) => {
  let { userId, token } = { ...req.query, ...req.body };
  
  // If token is missing in body/query, check Authorization header
  if (!token && req.headers.authorization) {
    token = req.headers.authorization.split(' ')[1];
  }

  let agentId = req.params.agentId || req.query.agentId || req.body.agentId;
  
  console.log(`[Auth Check] User: ${userId}, Agent: ${agentId}, Token: ${token ? token.substring(0, 4) + '...' : 'MISSING'}`);

  if (!userId || !token) {
    console.warn('[Auth Check] Missing userId or token');
    return res.status(400).send('Missing userId or token');
  }

  try {
    // 1. Check Global Token first
    const userRef = db.collection(`artifacts/clwhq-001/userConfigs`).doc(userId);
    const userSnap = await userRef.get();
    if (userSnap.exists && userSnap.data().globalReviewToken === token) {
      console.log(`[Auth Check] Success: Global token matched for ${userId}`);
      req.verifiedUserId = userId; // Attach verified userId so routes don't trust body
      return next();
    }

    // 2. Check Agent-specific Token
    if (agentId) {
      agentId = normalizeAgentId(agentId);
      const configPath = getUserConfigPath(userId);
      const configRef = db.collection(configPath).doc(agentId);
      const configSnap = await configRef.get();
      
      if (configSnap.exists && configSnap.data().reviewSecretToken === token) {
        console.log(`[Auth Check] Success: Agent token matched for ${agentId}`);
        req.verifiedUserId = userId;
        return next();
      } else {
        console.log(`[Auth Check] Agent token mismatch for ${agentId}. Expected: ${configSnap.exists ? configSnap.data().reviewSecretToken : 'NOT_FOUND'}`);
      }
    }

    // 3. Last Resort: Check if token matches ANY agent for this user only
    const configPath = getUserConfigPath(userId);
    const agentsSnap = await db.collection(configPath).get();
    const match = agentsSnap.docs.find(doc => doc.data().reviewSecretToken === token);
    if (match) {
      console.log(`[Auth Check] Success: Token matched other agent ${match.id}`);
      req.verifiedUserId = userId;
      return next();
    }

    console.warn(`[Auth Check] FINAL FAILURE for user ${userId} on agent ${agentId}`);
    res.status(403).send('Unauthorized: Invalid secret token');
  } catch (err) {
    console.error('[Auth Check] Error:', err.message);
    res.status(500).send('Internal Server Error');
  }
};




/**
 * Serve Favicon
 */
app.get('/favicon.svg', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'favicon.svg'));
});

/**
 * Centralized Review Dashboard
 */
app.get('/review', validateReviewToken, (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'dashboard.html'));
});

/**
 * Agent-Specific Review Interface
 */
app.get('/review/:agentId', validateReviewToken, (req, res) => {
  const { agentId } = req.params;
  const viewMap = {
    'linkedin-manager': 'linkedin.html',
    'facebook-manager': 'facebook.html',
    'instagram-manager': 'instagram.html'
  };

  const viewFile = viewMap[agentId] || 'generic_review.html';
  const filePath = path.join(__dirname, 'views', viewFile);
  
  // Fallback to linkedin.html if specific view doesn't exist yet (for testing)
  res.sendFile(filePath, (err) => {
    if (err) res.sendFile(path.join(__dirname, 'views', 'linkedin.html'));
  });
});

/**
 * API: Get Review Statistics (Pending Counts)
 */
app.get('/api/review/stats', validateReviewToken, async (req, res) => {
  const { userId } = req.query;
  
  try {
    const postsRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`);
    const q = postsRef.where('ownerId', '==', userId).where('status', '==', 'pending');
    const snap = await q.get();

    const stats = {};
    snap.docs.forEach(doc => {
      const agentId = doc.data().agentId;
      stats[agentId] = (stats[agentId] || 0) + 1;
    });

    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * LinkedIn Post Review Interface (Legacy Route - Redirecting)
 */
app.get('/linkedin-manager/review', (req, res) => {
  const query = new URLSearchParams(req.query).toString();
  res.redirect(`/review/linkedin-manager?${query}`);
});

/**
 * Get Pending Posts for Review
 */
app.get('/api/:agentId/posts', validateReviewToken, async (req, res) => {
  const { userId } = req.query;
  const agentId = normalizeAgentId(req.params.agentId);

  try {
    const postsRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`);
    let q = postsRef.where('agentId', '==', agentId).where('ownerId', '==', userId);
    
    const statusFilter = req.query.status;
    if (statusFilter && statusFilter !== 'all') {
      q = q.where('status', '==', statusFilter);
    } else if (!statusFilter) {
      q = q.where('status', '==', 'pending');
    }

    const snap = await q.get();
    const posts = snap.docs.map(doc => {
      const data = doc.data();
      return { 
        id: doc.id, 
        ...data,
        createdAt: data.createdAt ? (data.createdAt.toDate ? data.createdAt.toDate().toISOString() : data.createdAt) : null,
        scheduledAt: data.scheduledAt ? (data.scheduledAt.toDate ? data.scheduledAt.toDate().toISOString() : data.scheduledAt) : null,
        updatedAt: data.updatedAt ? (data.updatedAt.toDate ? data.updatedAt.toDate().toISOString() : data.updatedAt) : null
      };
    });

    // Sort by createdAt descending in memory to avoid index requirements
    posts.sort((a, b) => {
      const dateA = new Date(a.createdAt || 0);
      const dateB = new Date(b.createdAt || 0);
      return dateB - dateA;
    });

    res.json(posts);
  } catch (err) {
    console.error('[GetPosts] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});


/**
 * Post Approval Endpoint
 */
app.post('/api/:agentId/approve', validateReviewToken, async (req, res) => {
  const { userId, postId, action = 'approve' } = req.body;
  const agentId = normalizeAgentId(req.params.agentId);

  if (!postId) {
    return res.status(400).json({ error: 'Missing postId' });
  }

  try {
    // Update Post Status (with ownership verification)
    const postRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`).doc(postId);
    const postSnap = await postRef.get();

    if (!postSnap.exists || postSnap.data().ownerId !== userId) {
      return res.status(403).json({ error: 'Forbidden: Post does not belong to you' });
    }

    let finalStatus;
    if (action === 'approve') finalStatus = 'approved';
    else if (action === 'pending') finalStatus = 'pending';
    else finalStatus = 'rejected';

    await postRef.update({
      status: finalStatus,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({ success: true, status: finalStatus });
  } catch (err) {
    console.error('[Approve] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/media/delete
 * Deletes a file from the user's CDN folder via SFTP.
 * Body: userId, token, filepath (relative to user's folder, e.g. "ai-generated/img_xxx.png")
 */
app.post('/api/media/delete', validateReviewToken, async (req, res) => {
  const userId = req.verifiedUserId || req.body.userId;
  const { filepath } = req.body;

  if (!userId || !filepath) {
    return res.status(400).json({ error: 'Missing userId or filepath' });
  }

  // Security: prevent path traversal — resolve and verify it stays within user's folder
  const baseFolder = (process.env.CDN_FOLDER || '/var/www/cdn').replace(/\/$/, '');
  const userDir = `${baseFolder}/${userId}`;
  const normalizedPath = path.posix.normalize(filepath);
  const fullPath = path.posix.join(userDir, normalizedPath);

  // Verify the resolved path is within the user's directory
  if (!fullPath.startsWith(userDir + '/')) {
    return res.status(403).json({ error: 'Forbidden: path traversal detected' });
  }

  let conn;
  try {
    const { sftp, conn: connection } = await createSFTPConnection();
    conn = connection;

    await new Promise((resolve, reject) => {
      sftp.unlink(fullPath, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });

    conn.end();
    console.log(`[MediaDelete] Success: ${filepath} deleted for user ${userId}`);
    res.json({ success: true });
  } catch (err) {
    if (conn) conn.end();
    console.error('[MediaDelete] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Delete Post Endpoint
 */
app.post('/api/:agentId/delete', validateReviewToken, async (req, res) => {
  const { userId, postId } = req.body;
  const agentId = normalizeAgentId(req.params.agentId);

  if (!postId) {
    return res.status(400).json({ error: 'Missing postId' });
  }

  try {
    const postRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`).doc(postId);
    const postSnap = await postRef.get();

    if (!postSnap.exists || postSnap.data().ownerId !== userId) {
      return res.status(403).json({ error: 'Forbidden: Post does not belong to you' });
    }

    await postRef.delete();
    res.json({ success: true });
  } catch (err) {
    console.error('[PostPlan] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Post Mission Plan by Task ID
 */
app.post('/api/missions/post-plan-by-task', async (req, res) => {
  const { taskId, collectionName, missionId, plan } = req.body;

  if (!taskId || !missionId || !plan) {
    return res.status(400).json({ error: 'Missing taskId, missionId, or plan' });
  }

  try {
    const ownerId = await verifyTaskAndGetOwner(taskId, collectionName);

    const missionRef = db.collection(`artifacts/clwhq-001/public/data/missions`).doc(missionId);
    await missionRef.update({
      plan,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    console.log(`[PostPlanByTask] Success: Plan updated for mission ${missionId} by owner ${ownerId} via task ${taskId}`);
    res.json({ success: true });
  } catch (err) {
    console.error('[PostPlanByTask] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});


/**
 * Batch Delete Posts
 */
app.post('/api/:agentId/batch-delete', validateReviewToken, async (req, res) => {
  const { userId, postIds } = req.body;
  const agentId = normalizeAgentId(req.params.agentId);

  if (!Array.isArray(postIds) || postIds.length === 0) {
    return res.status(400).json({ error: 'Missing postIds array' });
  }

  try {
    const postsRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`);
    const batch = db.batch();
    let count = 0;

    // We fetch to verify ownership for each post
    const snapshots = await Promise.all(postIds.map(id => postsRef.doc(id).get()));
    
    snapshots.forEach(snap => {
      if (snap.exists && snap.data().ownerId === userId) {
        batch.delete(snap.ref);
        count++;
      }
    });

    if (count > 0) {
      await batch.commit();
    }

    res.json({ success: true, count });
  } catch (err) {
    console.error('[BatchDelete] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});


/**
 * Update Post Data (Content, Media, Schedule)
 */
app.post('/api/:agentId/update', validateReviewToken, async (req, res) => {
  const { userId, postId, content, mediaUrl, scheduledAt } = req.body;
  const agentId = normalizeAgentId(req.params.agentId);

  if (!postId) {
    return res.status(400).json({ error: 'Missing postId' });
  }

  try {
    const postRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`).doc(postId);
    const postSnap = await postRef.get();

    if (!postSnap.exists || postSnap.data().ownerId !== userId) {
      return res.status(403).json({ error: 'Forbidden: Post does not belong to you' });
    }

    const updateData = {
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    if (content !== undefined) updateData.content = content;
    if (mediaUrl !== undefined) updateData.mediaUrl = mediaUrl;
    if (scheduledAt !== undefined) {
      updateData.scheduledAt = scheduledAt ? admin.firestore.Timestamp.fromDate(new Date(scheduledAt)) : null;
    }

    await postRef.update(updateData);
    res.json({ success: true });
  } catch (err) {
    console.error('[UpdatePost] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});


/**
 * Create New Post
 */
app.post('/api/:agentId/create', validateReviewToken, async (req, res) => {
  const { userId, content, mediaUrl, scheduledAt } = req.body;
  const agentId = normalizeAgentId(req.params.agentId);

  if (!content) {
    return res.status(400).json({ error: 'Missing content' });
  }

  try {
    const postsRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`);
    const newPost = {
      agentId,
      ownerId: userId,
      content,
      mediaUrl: mediaUrl || null,
      status: 'pending',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    if (scheduledAt) {
      newPost.scheduledAt = admin.firestore.Timestamp.fromDate(new Date(scheduledAt));
    }

    const docRef = await postsRef.add(newPost);
    res.json({ success: true, id: docRef.id });
  } catch (err) {
    console.error('[CreatePost] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});


/**
 * Batch Create New Posts
 */
app.post('/api/posts/batch-create', validateReviewToken, async (req, res) => {
  const { userId, posts } = req.body;

  if (!userId || !Array.isArray(posts) || posts.length === 0) {
    return res.status(400).json({ error: 'Missing userId or posts array' });
  }

  try {
    const postsRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`);
    const batch = db.batch();
    const createdIds = [];

    posts.forEach(post => {
      const newPostRef = postsRef.doc();
      const postData = {
        agentId: post.agentId || 'linkedin-manager',
        ownerId: userId,
        content: post.content,
        mediaUrl: post.mediaUrl || null,
        status: post.status || 'pending',
        targetUrn: post.targetUrn || null,
        targetName: post.targetName || null,
        targetPic: post.targetPic || null,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      };

      const scheduledAtVal = post.scheduledAt || post.scheduledFor;
      if (scheduledAtVal) {
        try {
          const date = new Date(scheduledAtVal);
          if (!isNaN(date.getTime())) {
            postData.scheduledAt = admin.firestore.Timestamp.fromDate(date);
          } else {
            console.warn(`[BatchCreate] Invalid date string received: ${scheduledAtVal}`);
          }
        } catch (e) {
          console.warn(`[BatchCreate] Error parsing date: ${scheduledAtVal}`, e.message);
        }
      }

      batch.set(newPostRef, postData);
      createdIds.push(newPostRef.id);
    });

    await batch.commit();

    res.json({ success: true, count: createdIds.length, ids: createdIds });
  } catch (err) {
    console.error('[BatchCreate] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Batch Create Posts by Task ID
 */
app.post('/api/posts/batch-create-by-task', async (req, res) => {
  const { taskId, collectionName, posts } = req.body;

  if (!taskId || !Array.isArray(posts) || posts.length === 0) {
    return res.status(400).json({ error: 'Missing taskId or posts array' });
  }

  try {
    const ownerId = await verifyTaskAndGetOwner(taskId, collectionName);
    
    // Fetch the task to retrieve the parent_mission_id
    const taskColl = collectionName || 'artifacts/clwhq-001/public/data/silent_tasks';
    const taskSnap = await db.collection(taskColl).doc(taskId).get();
    const taskData = taskSnap.exists ? taskSnap.data() : {};
    const parentMissionId = taskData.metadata?.parent_mission_id || taskData.missionId || null;
    
    const postsRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`);
    const batch = db.batch();
    const createdIds = [];

    posts.forEach(post => {
      const newPostRef = postsRef.doc();
      const postData = {
        agentId: post.agentId || 'linkedin-manager',
        ownerId: ownerId,
        taskId: taskId,
        parent_mission_id: parentMissionId,
        content: post.content,
        mediaUrl: post.mediaUrl || null,
        status: post.status || 'pending',
        targetUrn: post.targetUrn || null,
        targetName: post.targetName || null,
        targetPic: post.targetPic || null,
        isMediaPending: post.isMediaPending || false,
        isGenerated: post.isGenerated || false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      };

      const scheduledAtVal = post.scheduledAt || post.scheduledFor;
      if (scheduledAtVal) {
        try {
          const date = new Date(scheduledAtVal);
          if (!isNaN(date.getTime())) {
            postData.scheduledAt = admin.firestore.Timestamp.fromDate(date);
          }
        } catch (e) {}
      }

      batch.set(newPostRef, postData);
      createdIds.push(newPostRef.id);
    });

    await batch.commit();
    console.log(`[BatchCreateByTask] Success: ${createdIds.length} posts created for ${ownerId} via task ${taskId}`);

    // Update the task document metadata with targetName and targetUrn
    const firstPost = posts[0];
    if (firstPost && firstPost.targetName) {
      try {
        const coll = collectionName || 'artifacts/clwhq-001/public/data/tasks';
        const taskRef = db.collection(coll).doc(taskId);
        await taskRef.set({
          metadata: {
            targetName: firstPost.targetName,
            targetUrn: firstPost.targetUrn || null,
            has_posts: true
          }
        }, { merge: true });
        console.log(`[BatchCreateByTask] Updated task ${taskId} metadata with targetName: ${firstPost.targetName} and has_posts: true`);
      } catch (err) {
        console.error(`[BatchCreateByTask] Failed to update task metadata:`, err.message);
      }
    }

    res.json({ success: true, count: createdIds.length, ids: createdIds });
  } catch (err) {
    console.error('[BatchCreateByTask] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Update Post by Task ID
 * Allows skills to update a post's mediaUrl or content using task-based authentication.
 */
app.post('/api/posts/update-by-task', async (req, res) => {
  const { taskId, collectionName, postId, updateData } = req.body;

  if (!taskId || !postId || !updateData) {
    return res.status(400).json({ error: 'Missing taskId, postId, or updateData' });
  }

  try {
    const ownerId = await verifyTaskAndGetOwner(taskId, collectionName);
    
    let docRef = db.collection(`artifacts/clwhq-001/public/data/pending_posts`).doc(postId);
    let docSnap = await docRef.get();
    let isTaskOrMission = false;

    if (!docSnap.exists) {
      docRef = db.collection(`artifacts/clwhq-001/public/data/tasks`).doc(postId);
      docSnap = await docRef.get();
      isTaskOrMission = true;
    }

    if (!docSnap.exists) {
      docRef = db.collection(`artifacts/clwhq-001/public/data/missions`).doc(postId);
      docSnap = await docRef.get();
      isTaskOrMission = true;
    }

    if (!docSnap.exists) {
      return res.status(404).json({ error: `Forbidden: Document ${postId} not found in pending_posts, tasks, or missions` });
    }

    const docData = docSnap.data();
    if (docData.ownerId !== ownerId) {
      return res.status(403).json({ error: 'Forbidden: Document does not belong to the task owner' });
    }

    const sanitizedUpdate = {
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    if (updateData.content !== undefined) sanitizedUpdate.content = updateData.content;
    if (updateData.mediaUrl !== undefined) {
      sanitizedUpdate.mediaUrl = updateData.mediaUrl;
      
      // Propagate mediaUrl to the executing child task document so it has direct access to the generated asset URL
      if (taskId && taskId !== postId) {
        try {
          const taskColl = collectionName || 'artifacts/clwhq-001/public/data/tasks';
          const executingTaskRef = db.collection(taskColl).doc(taskId);
          await executingTaskRef.update({
            mediaUrl: updateData.mediaUrl,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          });
          console.log(`[UpdateByTask] Successfully propagated mediaUrl to executing task ${taskId}`);
        } catch (propErr) {
          try {
            // Fallback to alternate collection name
            const alternateColl = collectionName === 'artifacts/clwhq-001/public/data/silent_tasks'
              ? 'artifacts/clwhq-001/public/data/tasks'
              : 'artifacts/clwhq-001/public/data/silent_tasks';
            const executingTaskRef = db.collection(alternateColl).doc(taskId);
            await executingTaskRef.update({
              mediaUrl: updateData.mediaUrl,
              updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
            console.log(`[UpdateByTask] Successfully propagated mediaUrl to executing alternate task ${taskId}`);
          } catch (e) {
            console.error(`[UpdateByTask] Failed to propagate mediaUrl to executing task ${taskId}:`, e.message);
          }
        }
      }

      if (isTaskOrMission) {
        try {
          await docRef.collection('comments').add({
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
            role: 'agent',
            authorName: 'image-creator',
            content: `Ad creative image generated and uploaded. Media URL: ${updateData.mediaUrl}`
          });
          console.log(`[UpdateByTask] Auto-commented mediaUrl on task/mission ${postId}`);
        } catch (commentErr) {
          console.error('[UpdateByTask] Failed to add auto-comment:', commentErr.message);
        }
      }
    }
    if (updateData.status !== undefined) {
      sanitizedUpdate.status = isTaskOrMission ? 'enqueued' : updateData.status;
    }
    if (updateData.isMediaPending !== undefined) sanitizedUpdate.isMediaPending = updateData.isMediaPending;
    if (updateData.isGenerated !== undefined) sanitizedUpdate.isGenerated = updateData.isGenerated;
    if (updateData.scheduledAt !== undefined) {
      sanitizedUpdate.scheduledAt = admin.firestore.Timestamp.fromDate(new Date(updateData.scheduledAt));
    }

    await docRef.update(sanitizedUpdate);
    console.log(`[UpdateByTask] Success: Document ${postId} updated by owner ${ownerId} via task ${taskId}`);
    res.json({ success: true });
  } catch (err) {
    console.error('[UpdateByTask] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Post Mission Plan
 */
app.post('/api/missions/post-plan', validateReviewToken, async (req, res) => {
  const { missionId, plan } = req.body;

  if (!missionId || !plan) {
    return res.status(400).json({ error: 'Missing missionId or plan content' });
  }

  try {
    const missionRef = db.collection(`artifacts/clwhq-001/public/data/missions`).doc(missionId);
    const doc = await missionRef.get();
    
    if (!doc.exists) {
      return res.status(404).json({ error: `Mission ${missionId} not found` });
    }

    const missionData = doc.data();
    const nextStatus = missionData.approvePlanBeforeLaunch ? 'WaitingApproval' : 'Approved';

    await missionRef.update({
      plan_doc: plan,
      status: nextStatus,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({ success: true, status: nextStatus });
  } catch (err) {
    console.error('[PostPlan] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Spawn Mission Tasks
 */
app.post('/api/missions/post-tasks', validateReviewToken, async (req, res) => {
  const { missionId, userId, tasks, silent = false } = req.body;

  if (!userId || !Array.isArray(tasks) || tasks.length === 0) {
    return res.status(400).json({ error: 'Missing userId or tasks array' });
  }

  try {
    const publicTasksRef = db.collection(`artifacts/clwhq-001/public/data/tasks`);
    const silentTasksRef = db.collection(`artifacts/clwhq-001/public/data/silent_tasks`);
    const createdIds = [];

    for (const task of tasks) {
      const isSilent = task.silent || silent;
      const targetRef = isSilent ? silentTasksRef : publicTasksRef;

      const docRef = await targetRef.add({
        title: task.title || 'Execute Task',
        description: task.description || '',
        agentId: task.agentId || 'system',
        ownerId: userId,
        status: 'enqueued',
        progress: 0,
        startTime: admin.firestore.FieldValue.serverTimestamp(),
        metadata: {
          ...(task.metadata || {}),
          ...(missionId ? { parent_mission_id: missionId } : {}),
          isSilent: !!isSilent
        }
      });
      createdIds.push(docRef.id);
    }

    // Update mission status to In-Progress if missionId exists
    if (missionId) {
      await db.collection(`artifacts/clwhq-001/public/data/missions`).doc(missionId).update({
        tasksSpawned: true,
        status: 'In-Progress',
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    }

    res.json({ success: true, ids: createdIds });
  } catch (err) {
    console.error('[PostTasks] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Spawn Mission Tasks by Task ID
 */
app.post('/api/missions/post-tasks-by-task', async (req, res) => {
  const { taskId, collectionName, missionId, tasks, silent = false } = req.body;

  if (!taskId || !Array.isArray(tasks) || tasks.length === 0) {
    return res.status(400).json({ error: 'Missing taskId or tasks' });
  }

  try {
    const ownerId = await verifyTaskAndGetOwner(taskId, collectionName);

    const publicTasksRef = db.collection(`artifacts/clwhq-001/public/data/tasks`);
    const silentTasksRef = db.collection(`artifacts/clwhq-001/public/data/silent_tasks`);
    const batch = db.batch();
    const createdIds = [];

    tasks.forEach(task => {
      const targetRef = (task.silent || silent) ? silentTasksRef.doc() : publicTasksRef.doc();
      const taskData = {
        ...task,
        ownerId: ownerId,
        status: 'enqueued',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      };
      taskData.metadata = {
        ...(task.metadata || {}),
        ...(missionId ? { parent_mission_id: missionId } : {})
      };
      
      batch.set(targetRef, taskData);
      createdIds.push(targetRef.id);
    });

    await batch.commit();
    console.log(`[PostTasksByTask] Success: ${createdIds.length} tasks spawned for mission ${missionId} by owner ${ownerId} via task ${taskId}`);
    res.json({ success: true, ids: createdIds });
  } catch (err) {
    console.error('[PostTasksByTask] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Post to LinkedIn by Task ID (Backend Proxy)
 */
app.post('/api/linkedin/post-by-task', async (req, res) => {
  const { taskId, collectionName, target, content } = req.body;

  if (!taskId || !content) {
    return res.status(400).json({ error: 'Missing taskId or content' });
  }

  try {
    const ownerId = await verifyTaskAndGetOwner(taskId, collectionName);

    // 1. Fetch LinkedIn tokens for this owner
    const authPath = `artifacts/clwhq-001/userAuthorizations/${ownerId}/providers/linkedin_social`;
    const authSnap = await db.doc(authPath).get();

    if (!authSnap.exists) {
      return res.status(401).json({ error: 'LinkedIn authorization not found for this user.' });
    }

    const authData = authSnap.data();
    const credentials = authData.credentials || {};
    const token = credentials.linkedin_social_token || authData.linkedin_social_token;
    
    if (!token) {
      return res.status(401).json({ error: 'LinkedIn token missing from credentials.' });
    }

    // 2. Resolve URN
    let urn = null;
    if (target === 'personal') {
      const personalInfoRaw = credentials.LINKEDIN_PERSONAL_INFO || credentials.linkedin_personal_urn || credentials.linkedin_social_personal_urn || authData.LINKEDIN_PERSONAL_INFO || authData.linkedin_personal_urn || authData.linkedin_social_personal_urn;
      if (personalInfoRaw) {
        try {
          const info = typeof personalInfoRaw === 'string' ? JSON.parse(personalInfoRaw) : personalInfoRaw;
          urn = Array.isArray(info) ? info[0]?.urn : info.urn;
        } catch (e) { urn = personalInfoRaw; }
      }
    } else {
      const pageUrnRaw = credentials.LINKEDIN_PAGE_URN || credentials.linkedin_social_urn || authData.LINKEDIN_PAGE_URN || authData.linkedin_social_urn;
      if (pageUrnRaw) {
        try {
          const pages = typeof pageUrnRaw === 'string' ? JSON.parse(pageUrnRaw) : pageUrnRaw;
          if (Array.isArray(pages)) {
             // 1. Try to find a page matching the target name/slug
             const targetLower = target.toLowerCase();
             const match = pages.find(p => 
               (p.name && p.name.toLowerCase().includes(targetLower)) || 
               (p.urn && p.urn.toLowerCase().includes(targetLower))
             );
             
             if (match) {
               urn = match.urn;
               console.log(`[LinkedIn] Matched page for target '${target}': ${match.name} (${urn})`);
             } else {
               // Fallback to first page if no match found
               urn = pages[0]?.urn;
               console.log(`[LinkedIn] No exact match for target '${target}'. Falling back to first page: ${urn}`);
             }
          } else {
            urn = pages.urn || pages;
          }
        } catch (e) { urn = pageUrnRaw; }
      }
    }

    if (!urn) {
      return res.status(400).json({ error: `Could not resolve LinkedIn URN for target: ${target}` });
    }

    // 3. Post to LinkedIn
    const authorUrn = urn.includes(':') ? urn : (target === 'personal' ? `urn:li:person:${urn}` : `urn:li:organization:${urn}`);
    
    const postData = {
      author: authorUrn,
      lifecycleState: "PUBLISHED",
      specificContent: {
        "com.linkedin.ugc.ShareContent": {
          shareCommentary: { text: content },
          shareMediaCategory: "NONE"
        }
      },
      visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" }
    };

    const response = await axios.post('https://api.linkedin.com/v2/ugcPosts', postData, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0'
      }
    });

    let link = null;
    if (response.data.id) {
      link = `https://www.linkedin.com/feed/update/${response.data.id}`;
    }

    console.log(`[LinkedInPostByTask] Success: Posted to ${target} for owner ${ownerId} via task ${taskId}`);
    res.json({ success: true, link });

  } catch (err) {
    const errorDetails = err.response?.data || {};
    const statusCode = err.response?.status || 500;
    
    console.error(`[LinkedInPostByTask] Failure (Status ${statusCode}):`, JSON.stringify(errorDetails, null, 2));
    console.error(`[LinkedInPostByTask] Error Message:`, err.message);

    res.status(statusCode).json({ 
      error: err.message, 
      details: errorDetails,
      hint: errorDetails.message || 'Check your LinkedIn permissions or URN format.'
    });
  }
});


/**
 * Helper: Verify Token for Publicly-Accessible Config Routes
 * These routes use companyId as a slug but still require a token for privacy.
 */
const verifyConfigAccess = async (companyId, token) => {
  if (!companyId) return null;
  const configRef = db.collection(`artifacts/clwhq-001/userConfigs`);
  
  // 1. Try finding by companyId field
  let snap = await configRef.where('companyId', '==', companyId).limit(1).get();
  let data = !snap.empty ? snap.docs[0].data() : null;

  // 2. Fallback: Try finding by doc ID (userId)
  if (!data) {
    const userSnap = await configRef.doc(companyId).get();
    if (userSnap.exists) data = userSnap.data();
  }

  if (!data) return null;

  // 3. Verify token (optional for now to avoid breaking changes, but recommended)
  // If no token is provided, we might still allow access if the user hasn't explicitly locked it,
  // but for "Clawforce" security, we should enforce it.
  if (token && data.globalReviewToken === token) return data;
  
  // If no token provided in request, but one exists in DB, we reject.
  if (!token && data.globalReviewToken) return null;

  // If no token exists in DB yet, we allow (legacy support)
  return data;
};

/**
 * Public/Agent Identity Endpoints
 */
app.get('/icp/:companyId', async (req, res) => {
  const { companyId } = req.params;
  const { token } = req.query;
  try {
    const data = await verifyConfigAccess(companyId, token);
    if (!data) return res.status(401).send('Unauthorized: Invalid companyId or token');
    res.json({ icp: data.icp || 'No ICP generated yet.' });
  } catch (err) {
    console.error('[GetICP] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/brand/:companyId', async (req, res) => {
  const { companyId } = req.params;
  const { token } = req.query;
  try {
    const data = await verifyConfigAccess(companyId, token);
    if (!data) return res.status(401).send('Unauthorized: Invalid companyId or token');
    res.json({ brandInfo: data.brandInfo || 'No brand guidelines generated yet.' });
  } catch (err) {
    console.error('[GetBrand] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/visuals/:companyId', async (req, res) => {
  const { companyId } = req.params;
  const { token } = req.query;
  try {
    const data = await verifyConfigAccess(companyId, token);
    if (!data) return res.status(401).send('Unauthorized: Invalid companyId or token');
    res.json({ 
      imageGuidelines: data.imageGuidelines || 'No visual guidelines generated yet.',
      logoUrl: data.logoUrl || ''
    });
  } catch (err) {
    console.error('[GetVisuals] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/identity/:companyId', async (req, res) => {
  const { companyId } = req.params;
  const { token } = req.query;
  try {
    const data = await verifyConfigAccess(companyId, token);
    if (!data) return res.status(401).send('Unauthorized: Invalid companyId or token');
    res.json({ companyInfo: data.companyInfo || 'No company info provided.' });
  } catch (err) {
    console.error('[GetIdentity] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Generic Update User Config by Task ID
 * Allows skills to update any field in userConfigs (e.g. brandInfo, imageGuidelines)
 */
app.post('/api/user/update-config-by-task', async (req, res) => {
  const { taskId, collectionName, field, content } = req.body;

  if (!taskId || !field || content === undefined) {
    return res.status(400).json({ error: 'Missing taskId, field, or content' });
  }

  const allowedFields = ['icp', 'brandInfo', 'imageGuidelines', 'companyInfo', 'logoUrl'];
  if (!allowedFields.includes(field)) {
    return res.status(400).json({ error: `Field '${field}' is not allowed for update.` });
  }

  try {
    const ownerId = await verifyTaskAndGetOwner(taskId, collectionName);
    
    const configRef = db.collection('artifacts/clwhq-001/userConfigs').doc(ownerId);
    await configRef.set(
      { [field]: content, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true }
    );

    console.log(`[UpdateConfigByTask] Success: Field '${field}' updated for owner ${ownerId} via task ${taskId}`);
    res.json({ success: true, ownerId });
  } catch (err) {
    console.error('[UpdateConfigByTask] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Update ICP by Task ID (Skill-safe endpoint)
 *
 * Accepts taskId + collectionName instead of userId + token.
 * The backend looks up the task in Firestore (using admin SDK) to get the
 * authoritative ownerId server-side. This bypasses the broken token/userId
 * chain when skills run on a remote VPS with stale .env credentials.
 *
 * Security: taskId is a random, unguessable Firestore document ID.
 *           The task must exist and be in-progress to prevent replays.
 */
app.post('/api/user/update-icp-by-task', async (req, res) => {
  const { taskId, collectionName, icp } = req.body;

  if (!taskId || !icp) {
    return res.status(400).json({ error: 'Missing taskId or icp' });
  }

  // Default to the silent_tasks collection if not specified
  const collection = collectionName || 'artifacts/clwhq-001/public/data/silent_tasks';

  try {
    // 1. Fetch the task to get the authoritative ownerId
    const taskRef = db.collection(collection).doc(taskId);
    const taskSnap = await taskRef.get();

    if (!taskSnap.exists) {
      console.warn(`[UpdateICP] Task ${taskId} not found in ${collection}`);
      return res.status(404).json({ error: `Task ${taskId} not found` });
    }

    const taskData = taskSnap.data();
    const ownerId = taskData.ownerId;

    if (!ownerId) {
      return res.status(400).json({ error: 'Task has no ownerId' });
    }

    // 2. Validate task is active (prevents replay of old task IDs)
    if (taskData.status !== 'in-progress' && taskData.status !== 'enqueued') {
      console.warn(`[UpdateICP] Task ${taskId} is in status '${taskData.status}', not active. Rejecting.`);
      return res.status(403).json({ error: `Task is not active (status: ${taskData.status})` });
    }

    // 3. Write ICP to the correct user's config
    const icpContent = icp.substring(0, 5000);
    const configRef = db.collection('artifacts/clwhq-001/userConfigs').doc(ownerId);
    await configRef.set(
      { icp: icpContent, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true }
    );

    console.log(`[UpdateICP] Success: ICP written for owner ${ownerId} via task ${taskId}`);
    res.json({ success: true, ownerId });

  } catch (err) {
    console.error('[UpdateICP] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Update User Config (e.g. ICP)
 */
app.post('/api/user/update-config', validateReviewToken, async (req, res) => {
  // SECURITY: Use the userId that was verified by the token middleware,
  // NOT the userId from req.body (which could be spoofed or stale).
  const verifiedUserId = req.verifiedUserId;
  const { updates } = req.body;

  if (!verifiedUserId || !updates) {
    return res.status(400).send('Missing verified userId or updates');
  }

  // Sanity check: warn if body userId differs from verified userId
  if (req.body.userId && req.body.userId !== verifiedUserId) {
    console.warn(`[UpdateConfig] SECURITY: body.userId (${req.body.userId}) !== verifiedUserId (${verifiedUserId}). Using verified.`);
  }

  try {
    const configRef = db.collection(`artifacts/clwhq-001/userConfigs`).doc(verifiedUserId);
    await configRef.set({
      ...updates,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    console.log(`[UpdateConfig] Success: wrote to userConfig for ${verifiedUserId}`);
    res.json({ success: true });
  } catch (err) {
    console.error('[UpdateConfig] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Spawn Mission Tasks
 */
app.post('/api/missions/post-tasks', validateReviewToken, async (req, res) => {
  const { missionId, userId, tasks, silent = false } = req.body;

  if (!missionId || !userId || !Array.isArray(tasks) || tasks.length === 0) {
    return res.status(400).json({ error: 'Missing missionId, userId, or tasks array' });
  }

  try {
    const publicTasksRef = db.collection(`artifacts/clwhq-001/public/data/tasks`);
    const silentTasksRef = db.collection(`artifacts/clwhq-001/public/data/silent_tasks`);
    const createdIds = [];

    for (const task of tasks) {
      const isSilent = task.silent || silent;
      const targetRef = isSilent ? silentTasksRef : publicTasksRef;

      const docRef = await targetRef.add({
        title: task.title || 'Execute Task',
        description: task.description || '',
        agentId: task.agentId || 'system',
        ownerId: userId,
        status: 'enqueued',
        progress: 0,
        startTime: admin.firestore.FieldValue.serverTimestamp(),
        metadata: {
          ...(task.metadata || {}),
          parent_mission_id: missionId,
          isSilent: !!isSilent
        }
      });
      createdIds.push(docRef.id);
    }

    // Update mission status to In-Progress
    await db.collection(`artifacts/clwhq-001/public/data/missions`).doc(missionId).update({
      tasksSpawned: true,
      status: 'In-Progress',
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({ success: true, count: createdIds.length, ids: createdIds });
  } catch (err) {
    console.error('[PostTasks] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// Mission Analytics API
// ═══════════════════════════════════════════════════════════════════════

/**
 * GET /api/missions/:missionId/analytics
 * Aggregates performance metrics for a mission's published posts.
 * Query: userId (required) — the mission owner's UID
 */
app.get('/api/missions/:missionId/analytics', async (req, res) => {
  const { missionId } = req.params;
  const { userId } = req.query;

  if (!missionId || !userId) {
    return res.status(400).json({ error: 'Missing missionId or userId' });
  }

  try {
    // Verify mission exists and belongs to this user
    const missionRef = db.collection('artifacts/clwhq-001/public/data/missions').doc(missionId);
    const missionSnap = await missionRef.get();

    if (!missionSnap.exists) {
      return res.status(404).json({ error: 'Mission not found' });
    }

    const missionData = missionSnap.data();
    if (missionData.ownerId !== userId) {
      return res.status(403).json({ error: 'Unauthorized: mission does not belong to this user' });
    }

    const analytics = await aggregateMissionAnalytics(missionId, userId, db, PERFORMANCE);
    res.json(analytics);
  } catch (err) {
    console.error('[MissionAnalytics] Error:', err.message);
    res.status(500).json({ error: 'Failed to aggregate mission analytics' });
  }
});

/**
 * POST /api/missions/save-analytics-by-task
 * Saves AI-generated analytics report and cached metrics to the mission document.
 * Used by the mission-analyzer Taskforce agent via skill.
 */
app.post('/api/missions/save-analytics-by-task', async (req, res) => {
  const { taskId, collectionName, missionId, report, metrics, status } = req.body;

  if (!taskId || !missionId) {
    return res.status(400).json({ error: 'Missing taskId or missionId' });
  }

  try {
    const ownerId = await verifyTaskAndGetOwner(taskId, collectionName);

    // Verify mission ownership
    const missionRef = db.collection('artifacts/clwhq-001/public/data/missions').doc(missionId);
    const missionSnap = await missionRef.get();

    if (!missionSnap.exists) {
      return res.status(404).json({ error: 'Mission not found' });
    }

    const missionData = missionSnap.data();
    if (missionData.ownerId !== ownerId) {
      return res.status(403).json({ error: 'Unauthorized: task owner does not match mission owner' });
    }

    const updateData = {
      lastAnalyzedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    // Validate and cap report size to prevent abuse (max 50KB)
    if (report && typeof report === 'string') {
      updateData.analytics_report = report.substring(0, 50000);
    }

    if (metrics && typeof metrics === 'object') {
      updateData.analytics_metrics = metrics;
    }

    // Optionally update mission status (only allow valid transitions)
    const validStatuses = ['Scheduled', 'Completed', 'In-Progress'];
    if (status && typeof status === 'string' && validStatuses.includes(status)) {
      updateData.status = status;
    }

    await missionRef.update(updateData);

    console.log(`[SaveAnalytics] Success: Analytics saved for mission ${missionId} by owner ${ownerId} via task ${taskId}`);
    res.json({ success: true });
  } catch (err) {
    console.error('[SaveAnalytics] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/metrics/:provider', async (req, res) => {
  const { provider } = req.params;
  const { timeRange, targetId, userId, startDate, endDate, force } = req.query;

  try {
    const performanceLogic = PERFORMANCE[provider];
    if (!performanceLogic || !performanceLogic.fetchMetrics) {
      return res.status(404).json({ error: `Performance tracking not implemented for ${provider}` });
    }

    // Generate unique user-scoped cache key
    const cacheKey = crypto.createHash('sha256').update(JSON.stringify({
      provider,
      timeRange: timeRange || '',
      targetId: targetId || '',
      userId: userId || '',
      startDate: startDate || '',
      endDate: endDate || ''
    })).digest('hex');

    const cacheRef = db.collection('artifacts/clwhq-001/metricsCache').doc(cacheKey);

    // 2-hour cache expiration check
    const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

    if (force !== 'true') {
      const cachedDoc = await cacheRef.get();
      if (cachedDoc.exists) {
        const cacheData = cachedDoc.data();
        const age = Date.now() - (cacheData.lastFetched || 0);
        if (age < CACHE_TTL_MS) {
          console.log(`[Metrics] Serving cached metrics for ${provider} (key: ${cacheKey}, age: ${Math.round(age / 1000)}s)`);
          return res.json({
            ...cacheData.metrics,
            lastFetched: cacheData.lastFetched,
            isCached: true
          });
        }
      }
    }

    console.log(`[Metrics] Fetching live metrics for ${provider} (force: ${force === 'true'})`);
    const metrics = await performanceLogic.fetchMetrics(timeRange, targetId, userId, db, startDate, endDate);

    if (metrics && !metrics.error) {
      const lastFetched = Date.now();
      await cacheRef.set({
        metrics,
        lastFetched,
        provider,
        timeRange: timeRange || '',
        targetId: targetId || '',
        userId: userId || '',
        startDate: startDate || '',
        endDate: endDate || '',
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      return res.json({
        ...metrics,
        lastFetched,
        isCached: false
      });
    }

    res.json(metrics);
  } catch (err) {
    console.error(`[Metrics] Error for ${provider}:`, err.message);
    res.status(500).json({ error: err.message });
  }
});



// ═══════════════════════════════════════════════════════════════════════
// Media Library API — CDN File Management via SFTP
// ═══════════════════════════════════════════════════════════════════════

// Multer config — store uploads in OS temp dir, validate file type & size
const ALLOWED_MIME_TYPES = [
  'image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'image/svg+xml',
  'video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo'
];
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB per file

const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type "${file.mimetype}" is not allowed. Accepted: images and videos only.`));
    }
  }
});

/**
 * Helper: Create an SFTP connection to the CDN server
 * Returns { sftp, conn } — caller MUST call conn.end() when done.
 */
function createSFTPConnection() {
  return new Promise((resolve, reject) => {
    const conn = new SSHClient();
    const config = {
      host: process.env.CDN_SERVER,
      port: parseInt(process.env.CDN_PORT || '22', 10),
      username: process.env.CDN_USER || 'root'
    };

    // Support password auth (from .env CDN_PASSWORD or CDN_PASSWWORD — note: typo matches existing env)
    const password = process.env.CDN_PASSWORD || process.env.CDN_PASSWWORD;
    if (password) {
      config.password = password;
    }

    conn.on('ready', () => {
      conn.sftp((err, sftp) => {
        if (err) { conn.end(); return reject(err); }
        resolve({ sftp, conn });
      });
    });
    conn.on('error', reject);
    conn.connect(config);
  });
}

/**
 * Helper: Recursively list files in an SFTP directory
 */
async function sftpListDir(sftp, dirPath) {
  return new Promise((resolve, reject) => {
    sftp.readdir(dirPath, (err, list) => {
      if (err) {
        // Directory might not exist yet
        if (err.code === 2) return resolve([]);
        return reject(err);
      }
      resolve(list || []);
    });
  });
}

/**
 * Helper: Get stat of a file/dir via SFTP
 */
async function sftpStat(sftp, filePath) {
  return new Promise((resolve, reject) => {
    sftp.stat(filePath, (err, stats) => {
      if (err) return reject(err);
      resolve(stats);
    });
  });
}

/**
 * Helper: Recursively calculate total size of a directory
 */
async function sftpDirSize(sftp, dirPath) {
  let totalSize = 0;
  try {
    const list = await sftpListDir(sftp, dirPath);
    for (const item of list) {
      const fullPath = `${dirPath}/${item.filename}`;
      if (item.attrs.isDirectory()) {
        totalSize += await sftpDirSize(sftp, fullPath);
      } else {
        totalSize += item.attrs.size || 0;
      }
    }
  } catch (e) {
    // Ignore errors for directories that don't exist
  }
  return totalSize;
}

/**
 * Helper: Ensure a directory exists on SFTP
 */
async function sftpMkdir(sftp, dirPath) {
  return new Promise((resolve) => {
    sftp.mkdir(dirPath, (err) => {
      // Ignore error if directory already exists
      resolve();
    });
  });
}

/**
 * GET /api/media/list
 * Lists files in a user's CDN folder via SFTP.
 * Query: userId, token, folder (optional subfolder like 'ai-generated')
 */
app.get('/api/media/list', validateReviewToken, async (req, res) => {
  const userId = req.verifiedUserId || req.query.userId;
  const subfolder = req.query.folder || '';

  if (!userId) {
    return res.status(400).json({ error: 'Missing userId' });
  }

  // Security: sanitize subfolder to prevent traversal
  const safeSub = subfolder ? path.basename(subfolder) : '';
  const baseFolder = (process.env.CDN_FOLDER || '/var/www/cdn').replace(/\/$/, '');
  const userDir = safeSub
    ? `${baseFolder}/${userId}/${safeSub}`
    : `${baseFolder}/${userId}`;
  const urlPrefix = (process.env.CDN_URL_PREFIX || '').replace(/\/$/, '');

  let conn;
  try {
    const { sftp, conn: connection } = await createSFTPConnection();
    conn = connection;

    const rawList = await sftpListDir(sftp, userDir);

    const files = rawList.map(item => {
      const isDir = item.attrs.isDirectory();
      const relativePath = safeSub ? `${safeSub}/${item.filename}` : item.filename;
      return {
        name: item.filename,
        path: relativePath,
        size: item.attrs.size || 0,
        modifiedAt: item.attrs.mtime ? new Date(item.attrs.mtime * 1000).toISOString() : null,
        isDirectory: isDir,
        url: isDir ? null : `${urlPrefix}/${userId}/${relativePath}`,
        type: isDir ? 'folder' : (item.filename.match(/\.(mp4|webm|mov|avi)$/i) ? 'video' : 'image')
      };
    });

    // Sort: directories first, then by modified date descending
    files.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return (new Date(b.modifiedAt) - new Date(a.modifiedAt));
    });

    conn.end();
    res.json({ files });
  } catch (err) {
    if (conn) conn.end();
    console.error('[MediaList] Failure:', err.message);
    res.json({ files: [] }); // Return empty list if directory doesn't exist
  }
});

/**
 * POST /api/media/upload
 * Uploads a file to the user's CDN folder via SFTP.
 * Body (multipart): file, userId, token, folder (optional)
 */
app.post('/api/media/upload', validateReviewToken, upload.single('file'), async (req, res) => {
  const userId = req.verifiedUserId || req.body.userId;
  const subfolder = req.body.folder || '';

  if (!userId) {
    return res.status(400).json({ error: 'Missing userId' });
  }

  if (!req.file) {
    return res.status(400).json({ error: 'No file provided' });
  }

  // Security: Generate a unique, unpredictable filename
  const ext = path.extname(req.file.originalname).toLowerCase() || '.bin';
  const safeExt = ext.match(/^\.[a-z0-9]{1,6}$/i) ? ext : '.bin';
  const uniqueName = `${crypto.randomBytes(12).toString('hex')}${safeExt}`;

  // Security: sanitize subfolder
  const safeSub = subfolder ? path.basename(subfolder) : '';
  const baseFolder = (process.env.CDN_FOLDER || '/var/www/cdn').replace(/\/$/, '');
  const userDir = `${baseFolder}/${userId}`;
  const targetDir = safeSub ? `${userDir}/${safeSub}` : userDir;
  const remotePath = `${targetDir}/${uniqueName}`;
  const urlPrefix = (process.env.CDN_URL_PREFIX || '').replace(/\/$/, '');

  let conn;
  try {
    // Check storage quota
    const userProfileRef = db.collection(COLLECTIONS.USERS).doc(userId);
    const userSnap = await userProfileRef.get();
    const packageId = userSnap.exists ? userSnap.data().packageId : null;
    let maxStorageMB = 500; // Default

    if (packageId) {
      const pkgRef = db.collection(COLLECTIONS.PACKAGES).doc(packageId);
      const pkgSnap = await pkgRef.get();
      if (pkgSnap.exists) {
        maxStorageMB = pkgSnap.data().maxStorageMB || 500;
      }
    }

    const { sftp, conn: connection } = await createSFTPConnection();
    conn = connection;

    // Calculate current usage
    const currentUsage = await sftpDirSize(sftp, userDir);
    const maxBytes = maxStorageMB * 1024 * 1024;
    const newTotalBytes = currentUsage + req.file.size;

    if (newTotalBytes > maxBytes) {
      conn.end();
      // Clean up temp file
      fs.unlink(req.file.path, () => {});
      return res.status(413).json({
        error: 'Storage quota exceeded',
        usedMB: Math.round(currentUsage / (1024 * 1024) * 100) / 100,
        maxMB: maxStorageMB,
        fileSizeMB: Math.round(req.file.size / (1024 * 1024) * 100) / 100
      });
    }

    // Ensure directories exist
    await sftpMkdir(sftp, userDir);
    if (safeSub) {
      await sftpMkdir(sftp, targetDir);
    }

    // Upload file
    await new Promise((resolve, reject) => {
      sftp.fastPut(req.file.path, remotePath, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });

    conn.end();

    // Clean up temp file
    fs.unlink(req.file.path, () => {});

    const relPath = safeSub ? `${safeSub}/${uniqueName}` : uniqueName;
    const mediaUrl = `${urlPrefix}/${userId}/${relPath}`;

    console.log(`[MediaUpload] Success: ${uniqueName} uploaded for user ${userId} (${req.file.size} bytes)`);
    res.json({
      success: true,
      mediaUrl,
      filename: uniqueName,
      originalName: req.file.originalname,
      size: req.file.size,
      type: req.file.mimetype
    });
  } catch (err) {
    if (conn) conn.end();
    // Clean up temp file on error
    if (req.file && req.file.path) fs.unlink(req.file.path, () => {});
    console.error('[MediaUpload] Failure:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/media/usage
 * Returns storage usage stats for a user.
 * Query: userId, token
 */
app.get('/api/media/usage', validateReviewToken, async (req, res) => {
  const userId = req.verifiedUserId || req.query.userId;

  if (!userId) {
    return res.status(400).json({ error: 'Missing userId' });
  }

  const baseFolder = (process.env.CDN_FOLDER || '/var/www/cdn').replace(/\/$/, '');
  const userDir = `${baseFolder}/${userId}`;

  let conn;
  try {
    // Get max storage from user's package
    const userProfileRef = db.collection(COLLECTIONS.USERS).doc(userId);
    const userSnap = await userProfileRef.get();
    const packageId = userSnap.exists ? userSnap.data().packageId : null;
    let maxStorageMB = 500;

    if (packageId) {
      const pkgRef = db.collection(COLLECTIONS.PACKAGES).doc(packageId);
      const pkgSnap = await pkgRef.get();
      if (pkgSnap.exists) {
        maxStorageMB = pkgSnap.data().maxStorageMB || 500;
      }
    }

    const { sftp, conn: connection } = await createSFTPConnection();
    conn = connection;

    const usedBytes = await sftpDirSize(sftp, userDir);
    conn.end();

    const usedMB = Math.round(usedBytes / (1024 * 1024) * 100) / 100;
    const percentUsed = maxStorageMB > 0 ? Math.round((usedMB / maxStorageMB) * 10000) / 100 : 0;

    res.json({
      usedBytes,
      usedMB,
      maxMB: maxStorageMB,
      percentUsed: Math.min(percentUsed, 100)
    });
  } catch (err) {
    if (conn) conn.end();
    console.error('[MediaUsage] Failure:', err.message);
    // Return defaults if CDN folder doesn't exist yet
    res.json({ usedBytes: 0, usedMB: 0, maxMB: 500, percentUsed: 0 });
  }
});


const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`📡 Multi-Provider OAuth Backend listening on port ${PORT}`);
});
// Watcher reload trigger: CDN configs updated.
