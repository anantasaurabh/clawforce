import fs from 'fs';
import https from 'https';
import http from 'http';
import { URL } from 'url';

// 1. Read input (Flexible: Arg > File > Stdin)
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

        const report = params.report;
        const status = params.status || null;

        const backendUrl = env.CLAWFORCE_BACKEND_URL || env.clawforce_backend_url
            || process.env.CLAWFORCE_BACKEND_URL
            || 'https://dev-backend-clawforce.altovation.in';

        const taskId = env.OPENCLAW_TASK_ID || process.env.OPENCLAW_TASK_ID;
        const collectionName = env.COLLECTION_NAME || process.env.COLLECTION_NAME;
        const missionId = env.OPENCLAW_MISSION_ID || process.env.OPENCLAW_MISSION_ID || params.missionId;

        if (!report) {
            console.log(JSON.stringify({ status: "error", message: "No report provided." }));
            process.exit(1);
        }

        if (!missionId) {
            console.log(JSON.stringify({ status: "error", message: "Missing missionId." }));
            process.exit(1);
        }

        if (!taskId) {
            console.log(JSON.stringify({ status: "error", message: "Missing taskId. Cannot authenticate." }));
            process.exit(1);
        }

        console.error(`[save-mission-analytics] Saving analytics report for mission ${missionId}...`);

        const payload = {
            taskId,
            collectionName,
            missionId,
            report,
        };

        if (status) {
            payload.status = status;
        }

        const result = await postJson(backendUrl, '/api/missions/save-analytics-by-task', payload);

        if (result.statusCode === 200 || result.statusCode === 201) {
            console.log(JSON.stringify({
                status: "success",
                message: `Analytics report saved successfully${status ? ` and mission status updated to '${status}'` : ''}.`
            }));
        } else {
            console.log(JSON.stringify({
                status: "error",
                message: `Backend API returned ${result.statusCode}: ${result.body}`
            }));
            process.exit(1);
        }

    } catch (err) {
        console.log(JSON.stringify({ status: "error", message: "Failed to save analytics: " + err.message }));
        process.exit(1);
    }
})();
