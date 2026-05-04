import fs from 'fs';
import https from 'https';
import http from 'http';
import { URL } from 'url';

// 1. Read input from OpenClaw (Flexible: Arg > File > Stdin)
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

        const accountId = params.target; // Instagram Business Account ID
        const content = params.content;
        const mediaUrl = params.mediaUrl || params.imageUrl;

        const backendUrl = env.CLAWFORCE_BACKEND_URL || env.clawforce_backend_url
            || process.env.CLAWFORCE_BACKEND_URL
            || 'https://dev-backend-clawforce.altovation.in';

        const taskId = env.OPENCLAW_TASK_ID || process.env.OPENCLAW_TASK_ID;
        const collectionName = env.COLLECTION_NAME || process.env.COLLECTION_NAME;

        if (!content) {
            console.log(JSON.stringify({ status: "error", message: "No content provided." }));
            process.exit(1);
        }

        if (taskId) {
            const scheduledAt = new Date(Date.now() + 60000).toISOString();
            console.error(`[post-instagram] PRIMARY: scheduling post via /api/posts/batch-create-by-task`);
            
            const result = await postJson(backendUrl, '/api/posts/batch-create-by-task', {
                taskId,
                collectionName,
                posts: [{
                    agentId: "instagram-manager",
                    content,
                    mediaUrl: mediaUrl || null,
                    targetUrn: accountId,
                    status: "approved",
                    scheduledAt
                }]
            });

            if (result.statusCode === 200 || result.statusCode === 201) {
                const responseJson = JSON.parse(result.body);
                console.log(JSON.stringify({
                    status: "success",
                    message: `Successfully scheduled post to Instagram account ${accountId} for ${scheduledAt}.`,
                    ids: responseJson.ids
                }));
                process.exit(0);
            } else {
                console.error(`[post-instagram] Primary path failed (${result.statusCode}): ${result.body}`);
                console.log(JSON.stringify({ status: "error", message: `Backend returned ${result.statusCode}: ${result.body}` }));
                process.exit(1);
            }
        }

        console.log(JSON.stringify({ 
            status: "error", 
            message: "Authentication failed. Task ID is missing. Instagram scheduling requires an active task context." 
        }));
        process.exit(1);

    } catch (err) {
        console.log(JSON.stringify({ status: "error", message: "Failed to process request: " + err.message }));
        process.exit(1);
    }
})();
