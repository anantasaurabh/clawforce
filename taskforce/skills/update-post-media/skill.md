---
name: update-post-media
version: 1.0.0
description: Updates a pending post's media URL and clears the pending flag.
metadata: {"clawdbot": {"emoji": "🖼️", "requires": {"bins": ["node"]}}, "entrypoint": "node update-media.js"}
---

# Update Post Media

This skill allows agents to update a pending post's media URL using task-based authentication. 
It also automatically sets `isMediaPending` to `false` and `isGenerated` to `true`.

## Parameters

- **postId** (string, required): The ID of the post to update.
- **mediaUrl** (string, required): The new CDN URL for the image/video.

## Required Environment Variables

- `OPENCLAW_TASK_ID` — The Firestore document ID of the active task.
- `COLLECTION_NAME` — The Firestore collection path for the task.
- `CLAWFORCE_BACKEND_URL` — Backend base URL.
