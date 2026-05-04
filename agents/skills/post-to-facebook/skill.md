---
name: post-to-facebook
version: 2.0.0
description: Schedules a Facebook post via the Clawforce backend for automated publishing.
metadata: {"clawdbot": {"emoji": "📱", "requires": {"bins": ["node"]}}, "entrypoint": "node scripts/post.js"}
---

# Facebook Manager

This tool allows the agent to schedule updates to Facebook pages. Instead of posting directly, it queues the post in the Clawforce backend, where the `cron-scheduler` handles the actual publication using managed credentials.

## Parameters

- **target** (string, required): The Facebook Page ID to post to.
- **content** (string, required): The text content of the post.
- **mediaUrl** (string, optional): A URL to an image or video to include in the post.

## Required Environment Variables

- `OPENCLAW_TASK_ID` — The ID of the active task.
- `COLLECTION_NAME` — The Firestore collection path for the task.
- `CLAWFORCE_BACKEND_URL` — Backend base URL.

## Example (Internal Call)

```json
{
  "params": {
    "target": "123456789",
    "content": "Testing the Facebook Node.js tool! 🚀",
    "mediaUrl": "https://example.com/image.jpg"
  },
  "context": {
    "env": {
      "OPENCLAW_TASK_ID": "task_abc",
      "COLLECTION_NAME": "artifacts/clwhq-001/public/data/tasks",
      "CLAWFORCE_BACKEND_URL": "https://dev-backend-clawforce.altovation.in"
    }
  }
}
```