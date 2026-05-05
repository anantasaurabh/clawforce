---
name: post-config-by-task
version: 1.0.0
description: Generic skill to save configuration fields (icp, brandInfo, imageGuidelines) to the user's Firestore configuration via the Clawforce backend.
metadata: {"clawdbot": {"emoji": "⚙️", "requires": {"bins": ["node"]}}, "entrypoint": "node post-config.js"}
---

# Config Poster (Generic)

This skill saves a specific configuration field to the user's Firestore via the Clawforce backend.

## Parameters

- **field** (string, required): The field to update. Allowed: `icp`, `brandInfo`, `imageGuidelines`, `companyInfo`.
- **content** (string, required): The content to save (usually markdown).

## Required Environment Variables

- `OPENCLAW_TASK_ID` — The Firestore document ID of the active task.
- `COLLECTION_NAME` — The Firestore collection path for the task.
- `CLAWFORCE_BACKEND_URL` — Backend base URL.
