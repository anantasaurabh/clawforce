---
name: post-icp
version: 2.0.0
description: Saves a generated Ideal Customer Profile (ICP) to the user's configuration via the Clawforce backend.
metadata: {"clawdbot": {"emoji": "📝", "requires": {"bins": ["node"]}}, "entrypoint": "node post-icp.js"}
---

# ICP Poster

This skill saves a generated Ideal Customer Profile (ICP) to the user's Firestore configuration via the Clawforce backend API.

It uses a **task-ID-based authentication** strategy: the backend looks up the active task in Firestore to resolve the correct `ownerId` server-side, bypassing any credential issues in the skill environment. A token-based fallback is available if STDIN context provides valid credentials.

## Usage

This skill is designed to be called natively by OpenClaw. It accepts a JSON object via command line argument, file path, or `stdin`.

## Parameters

- **icp** (string, required): The fully formatted ICP document in markdown (max 5000 characters).

## Required Environment Variables

These are injected by the runner and must be present in the OpenClaw agent environment:

- `OPENCLAW_TASK_ID` — The Firestore document ID of the active task. Used by the backend to resolve the correct user. **This is the primary auth mechanism.**
- `COLLECTION_NAME` — The Firestore collection path for the task (e.g. `artifacts/clwhq-001/public/data/silent_tasks`).
- `CLAWFORCE_BACKEND_URL` — Backend base URL (e.g. `https://dev-backend-clawforce.altovation.in`).

## Example (Native Call)
```json
{
  "params": {
    "icp": "# Ideal Customer Profile\n\n## Company Snapshot\n..."
  },
  "context": {
    "env": {
      "OPENCLAW_TASK_ID": "0Wu8B54VsU5qCWwcXQEN",
      "COLLECTION_NAME": "artifacts/clwhq-001/public/data/silent_tasks",
      "CLAWFORCE_BACKEND_URL": "https://dev-backend-clawforce.altovation.in"
    }
  }
}
```
