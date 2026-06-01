---
name: save-mission-analytics
version: 1.0.0
description: Saves an AI-generated analytics report and optionally updates the mission status.
metadata: {"clawdbot": {"emoji": "💾", "requires": {"bins": ["node"]}}, "entrypoint": "node save-mission-analytics.js"}
---

# Save Mission Analytics

This skill persists the AI-generated analytics report to the mission document in Firestore via the Clawforce backend. It can also optionally update the mission status based on the analyzer's assessment.

It uses **task-ID-based authentication**: the backend looks up the active task in Firestore to resolve the correct `ownerId` server-side.

## Usage

This skill is designed to be called natively by the Taskforce runner. It accepts a JSON object via command line argument, file path, or `stdin`.

## Parameters

- **report** (string, required): The complete markdown analytics report to save.
- **status** (string, optional): New mission status — one of 'Completed' or 'Scheduled'. Only set if the analysis warrants a status change.
