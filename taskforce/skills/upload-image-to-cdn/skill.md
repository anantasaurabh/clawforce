---
name: upload-image-to-cdn
version: 1.0.0
description: Uploads an image to the Clawforce CDN and updates a pending post.
metadata: {
  "clawdbot": { "emoji": "🖼️", "requires": { "bins": ["node", "scp"] } },
  "entrypoint": "node upload-image.js"
}
---

# 🖼️ Image CDN Uploader

This tool uploads a local image file to the configured CDN server via SCP and updates the corresponding post in Firestore with the new media URL.

## Parameters

- **localPath** (string, required): The absolute path to the image file on the local system.
- **postId** (string, optional): The Firestore document ID of the post in `pending_posts` to update. Omit for ad campaigns.
- **filename** (string, optional): The name to save the file as on the CDN. If not provided, a unique name will be generated.
- **subfolder** (string, optional): Subfolder within the user's CDN directory (e.g., `ai-generated`). When called by an AI agent, this defaults to `ai-generated`.
- **skipDbUpdate** (boolean, optional): If true (or if postId is omitted), skips the Firestore pending_posts update and returns only the CDN URL. Use this for Meta Ad campaigns where no pending post document exists.

## Required Environment Variables (Injected from GlobalVars)

- `CDN_SERVER`: The hostname or IP of the CDN server.
- `CDN_PORT`: The SSH port of the CDN server (defaults to 22).
- `CDN_FOLDER`: The target directory on the CDN server.
- `CDN_URL_PREFIX`: The public URL prefix (e.g., `https://cdn-clawforce.altovation.in/`).
- `CLAWFORCE_BACKEND_URL`: HQ Backend URL for updating the database.
- `OPENCLAW_TASK_ID`: Current task ID for authentication.
- `COLLECTION_NAME`: Current task collection for authentication.
