---
name: post-to-instagram
version: 2.0.0
description: Schedules an Instagram post via the Clawforce backend for automated publishing.
metadata: {"clawdbot": {"emoji": "📸", "requires": {"bins": ["node"]}}, "entrypoint": "node scripts/post.js"}
---

# Instagram Manager

This tool allows the agent to schedule updates to Instagram Business accounts. Instead of posting directly, it queues the post in the Clawforce backend, where the `cron-scheduler` handles the actual publication using managed credentials.

## Parameters

- **target** (string, required): The Instagram Business Account ID to post to.
- **content** (string, required): The caption for the post.
- **mediaUrl** (string, required): A URL to an image or video. Instagram requires media for all posts.

## Required Environment Variables

- `OPENCLAW_TASK_ID` — The ID of the active task.
- `COLLECTION_NAME` — The Firestore collection path for the task.
- `CLAWFORCE_BACKEND_URL` — Backend base URL.

## Example (Internal Call)

```json
{
  "params": {
    "target": "123456789",
    "content": "Testing the Instagram Node.js tool! 🚀",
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
