import fs from 'fs';
import { exec } from 'child_process';
import path from 'path';
import https from 'https';
import http from 'http';
import { URL } from 'url';
import crypto from 'crypto';

// 1. Read input from Taskforce (Flexible: Arg > File > Stdin)
let rawInput = '';
if (process.argv[2]) {
    const arg = process.argv[2];
    if (fs.existsSync(arg)) {
        rawInput = fs.readFileSync(arg, 'utf8');
    } else {
        rawInput = arg;
    }
} else {
    try {
        rawInput = fs.readFileSync(0, 'utf8');
    } catch (e) {}
}

if (!rawInput || !rawInput.trim()) {
    console.log(JSON.stringify({ status: "error", message: "No input received." }));
    process.exit(1);
}

function postJson(backendUrl, path, payload) {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify(payload);
        const url = new URL(`${backendUrl.replace(/\/$/, '')}${path}`);
        const protocol = url.protocol === 'https:' ? https : http;
        const options = {
            hostname: url.hostname,
            port: url.port || (url.protocol === 'https:' ? 443 : 80),
            path: url.pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body)
            }
        };
        const req = protocol.request(options, (res) => {
            let data = '';
            res.on('data', (d) => data += d);
            res.on('end', () => resolve({ statusCode: res.statusCode, body: data }));
        });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

(async () => {
    try {
        const data = JSON.parse(rawInput);
        const params = data.params || {};
        const env = data.context?.env || {};

        const localPath = params.localPath;
        const postId = params.postId || '';
        const skipDbUpdate = params.skipDbUpdate === true || !postId;
        let filename = params.filename;

        if (!localPath) {
            console.log(JSON.stringify({ status: "error", message: "Missing required parameter: localPath." }));
            process.exit(1);
        }

        if (!fs.existsSync(localPath)) {
            console.log(JSON.stringify({ status: "error", message: `Local file not found: ${localPath}` }));
            process.exit(1);
        }

        // Environment Variables
        const server = env.CDN_SERVER || process.env.CDN_SERVER;
        const user = env.CDN_USER || process.env.CDN_USER || 'root';
        const port = env.CDN_PORT || process.env.CDN_PORT || '22';
        const baseFolder = env.CDN_FOLDER || process.env.CDN_FOLDER || '/var/www/cdn';
        const urlPrefix = env.CDN_URL_PREFIX || process.env.CDN_URL_PREFIX || 'https://cdn-clawforce.altovation.in/';
        const backendUrl = env.CLAWFORCE_BACKEND_URL || process.env.CLAWFORCE_BACKEND_URL || 'https://dev-backend-clawforce.altovation.in';
        const taskId = env.OPENCLAW_TASK_ID || process.env.OPENCLAW_TASK_ID;
        const collectionName = env.COLLECTION_NAME || process.env.COLLECTION_NAME;
        const userId = env.USER_ID || process.env.USER_ID || 'shared';
        const password = env.CDN_PASSWORD || env.CDN_PASSWWORD || process.env.CDN_PASSWORD || process.env.CDN_PASSWWORD;

        // Determine subfolder — auto-route AI agent uploads to 'ai-generated'
        const agentId = env.AGENT_ID || process.env.AGENT_ID || '';
        const isAiAgent = agentId === 'image-creator' || (params.source === 'media-library');
        const subfolder = params.subfolder || (isAiAgent ? 'ai-generated' : '');

        if (!server) {
            console.log(JSON.stringify({ status: "error", message: "CDN_SERVER environment variable not set." }));
            process.exit(1);
        }

        // Generate filename if not provided
        if (!filename) {
            const ext = path.extname(localPath) || '.png';
            const hash = crypto.randomBytes(8).toString('hex');
            filename = `img_${Date.now()}_${hash}${ext}`;
        }

        // Prepare User Folder (with optional subfolder)
        const userFolderBase = `${baseFolder.replace(/\/$/, '')}/${userId}`;
        const userFolder = subfolder ? `${userFolderBase}/${subfolder}` : userFolderBase;
        
        // Helper to update DB and exit
        const updateDbAndExit = async () => {
            const relPath = subfolder ? `${userId}/${subfolder}/${filename}` : `${userId}/${filename}`;
            const mediaUrl = `${urlPrefix.replace(/\/$/, '')}/${relPath}`;

            // Skip Firestore update if skipDbUpdate is set or no postId provided (e.g. ad campaigns)
            if (skipDbUpdate) {
                console.log(JSON.stringify({
                    status: "success",
                    message: "Image uploaded to CDN successfully.",
                    mediaUrl: mediaUrl,
                    cdnUrl: mediaUrl
                }));
                process.exit(0);
                return;
            }

            if (taskId) {
                console.error(`[upload-image] Updating Firestore via task-based endpoint...`);
                const result = await postJson(backendUrl, '/api/posts/update-by-task', {
                    taskId,
                    collectionName,
                    postId,
                    updateData: { 
                        mediaUrl,
                        isMediaPending: false,
                        isGenerated: true,
                        status: 'approved'
                    }
                });

                if (result.statusCode === 200) {
                    console.log(JSON.stringify({
                        status: "success",
                        message: "Image uploaded and post updated successfully.",
                        mediaUrl: mediaUrl
                    }));
                    process.exit(0);
                } else {
                    console.log(JSON.stringify({
                        status: "error",
                        message: `Failed to update post in DB: ${result.body}`
                    }));
                    process.exit(1);
                }
            } else {
                console.log(JSON.stringify({
                    status: "success",
                    message: "Image uploaded successfully (DB not updated - no taskId provided).",
                    mediaUrl: mediaUrl
                }));
                process.exit(0);
            }
        };

        // PROGRESSIVE ENHANCEMENT: Direct Local Filesystem Optimization
        let localUploadSuccess = false;
        try {
            if (fs.existsSync(baseFolder)) {
                console.error(`[upload-image] Optimization: CDN Base Folder exists locally on the same VPS! Writing directly to local filesystem...`);
                fs.mkdirSync(userFolder, { recursive: true });
                fs.copyFileSync(localPath, path.join(userFolder, filename));
                console.error(`[upload-image] Success! File written locally to ${userFolder}/${filename}`);
                localUploadSuccess = true;
            }
        } catch (localErr) {
            console.error(`[upload-image] Local optimization failed/not writable: ${localErr.message}. Falling back to SSH/SCP...`);
        }

        if (localUploadSuccess) {
            await updateDbAndExit();
            return;
        }

        // Standard Fallback: SSH/SCP Remote Upload
        // Check if sshpass is available
        exec('which sshpass', (err) => {
            const hasSshpass = !err;
            let mkdirCmd = `ssh -p ${port} -o StrictHostKeyChecking=no ${user}@${server} "mkdir -p ${userFolder}"`;
            let scpCmd = `scp -P ${port} -o StrictHostKeyChecking=no "${localPath}" "${user}@${server}:${userFolder}/${filename}"`;

            if (hasSshpass && password) {
                console.error(`[upload-image] sshpass detected, using password authentication...`);
                // Escape single quotes in password for safety
                const escapedPassword = password.replace(/'/g, "'\\''");
                mkdirCmd = `sshpass -p '${escapedPassword}' ssh -p ${port} -o StrictHostKeyChecking=no ${user}@${server} "mkdir -p ${userFolder}"`;
                scpCmd = `sshpass -p '${escapedPassword}' scp -P ${port} -o StrictHostKeyChecking=no "${localPath}" "${user}@${server}:${userFolder}/${filename}"`;
            } else if (password) {
                console.error(`[upload-image] Password provided but sshpass is not installed. Falling back to default SSH/SCP (uses key auth)...`);
            } else {
                console.error(`[upload-image] No password provided. Using key-based SSH/SCP authentication...`);
            }

            console.error(`[upload-image] Creating folder: ${mkdirCmd.replace(password, '****')}`);
            exec(mkdirCmd, (mkdirError) => {
                if (mkdirError) {
                    console.error(`[upload-image] Warning: mkdir -p failed (might already exist or permission issue): ${mkdirError.message}`);
                }

                console.error(`[upload-image] Executing upload: ${scpCmd.replace(password, '****')}`);
                exec(scpCmd, async (error, stdout, stderr) => {
                    if (error) {
                        console.log(JSON.stringify({ 
                            status: "error", 
                            message: `SCP failed: ${error.message}`,
                            stderr: stderr 
                        }));
                        process.exit(1);
                    }

                    await updateDbAndExit();
                });
            });
        });
    } catch (err) {
        console.log(JSON.stringify({ status: "error", message: "Failed to process request: " + err.message }));
        process.exit(1);
    }
})();
