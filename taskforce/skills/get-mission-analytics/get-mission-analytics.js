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

function httpGet(backendUrl, path) {
    return new Promise((resolve, reject) => {
        const url = new URL(`${backendUrl.replace(/\/$/, '')}${path}`);
        const protocol = url.protocol === 'https:' ? https : http;
        const options = {
            hostname: url.hostname,
            port: url.port || (url.protocol === 'https:' ? 443 : 80),
            path: url.pathname + url.search,
            method: 'GET',
            headers: {
                'Accept': 'application/json'
            }
        };
        const req = protocol.request(options, (res) => {
            let data = '';
            res.on('data', (d) => data += d);
            res.on('end', () => resolve({ statusCode: res.statusCode, body: data }));
        });
        req.on('error', reject);
        req.end();
    });
}

(async () => {
    try {
        const data = JSON.parse(rawInput);
        const params = data.params || {};
        const env = data.context?.env || {};

        const backendUrl = env.CLAWFORCE_BACKEND_URL || env.clawforce_backend_url
            || process.env.CLAWFORCE_BACKEND_URL
            || 'https://dev-backend-clawforce.altovation.in';

        const missionId = params.missionId
            || env.OPENCLAW_MISSION_ID
            || process.env.OPENCLAW_MISSION_ID;

        const taskId = env.OPENCLAW_TASK_ID || process.env.OPENCLAW_TASK_ID;

        if (!missionId) {
            console.log(JSON.stringify({ status: "error", message: "Missing missionId." }));
            process.exit(1);
        }

        // Resolve the owner's userId from the task context
        // The backend endpoint requires userId for ownership verification
        const userId = env.USER_ID || process.env.USER_ID || env.OWNER_ID || process.env.OWNER_ID;

        if (!userId) {
            console.log(JSON.stringify({
                status: "error",
                message: "Missing userId / OWNER_ID in environment. Cannot fetch analytics without user context."
            }));
            process.exit(1);
        }

        console.error(`[get-mission-analytics] Fetching analytics for mission ${missionId}...`);

        const encodedUserId = encodeURIComponent(userId);
        const encodedMissionId = encodeURIComponent(missionId);
        const apiPath = `/api/missions/${encodedMissionId}/analytics?userId=${encodedUserId}`;

        const result = await httpGet(backendUrl, apiPath);

        if (result.statusCode === 200) {
            // Return the metrics to the agent
            const metrics = JSON.parse(result.body);
            console.log(JSON.stringify({
                status: "success",
                message: "Analytics fetched successfully.",
                data: metrics
            }));
        } else {
            console.log(JSON.stringify({
                status: "error",
                message: `Backend API returned ${result.statusCode}: ${result.body}`
            }));
            process.exit(1);
        }

    } catch (err) {
        console.log(JSON.stringify({ status: "error", message: "Failed to fetch analytics: " + err.message }));
        process.exit(1);
    }
})();
