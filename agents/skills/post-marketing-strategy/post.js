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

// Helper: POST JSON to backend, returns { statusCode, body }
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

        const field = params.field;
        const content = params.content || params.icp || params.text; // Fallbacks for compatibility
        
        const backendUrl = env.CLAWFORCE_BACKEND_URL || env.clawforce_backend_url
            || process.env.CLAWFORCE_BACKEND_URL
            || 'https://dev-backend-clawforce.altovation.in';

        const taskId = env.OPENCLAW_TASK_ID || process.env.OPENCLAW_TASK_ID;
        const collectionName = env.COLLECTION_NAME || process.env.COLLECTION_NAME;

        if (!field || !content) {
            console.log(JSON.stringify({ status: "error", message: "Missing 'field' or 'content' parameters." }));
            process.exit(1);
        }

        if (!taskId) {
            console.log(JSON.stringify({ status: "error", message: "Missing OPENCLAW_TASK_ID for authentication." }));
            process.exit(1);
        }

        console.error(`[post-config] Updating field '${field}' via taskId '${taskId}'`);

        const result = await postJson(backendUrl, '/api/user/update-config-by-task', {
            taskId,
            collectionName,
            field,
            content
        });

        if (result.statusCode === 200 || result.statusCode === 201) {
            console.log(JSON.stringify({
                status: "success",
                message: `Field '${field}' updated successfully.`
            }));
            process.exit(0);
        } else {
            console.log(JSON.stringify({
                status: "error",
                message: `Backend returned ${result.statusCode}: ${result.body}`
            }));
            process.exit(1);
        }

    } catch (err) {
        console.log(JSON.stringify({ status: "error", message: "Failed to process request: " + err.message }));
        process.exit(1);
    }
})();
