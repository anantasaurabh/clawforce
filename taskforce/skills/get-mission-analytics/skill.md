---
name: get-mission-analytics
version: 1.0.0
description: Fetches aggregated performance metrics for a mission's published posts from all connected platforms.
metadata: {"clawdbot": {"emoji": "📊", "requires": {"bins": ["node"]}}, "entrypoint": "node get-mission-analytics.js"}
---

# Get Mission Analytics

This skill fetches aggregated performance metrics for a mission by calling the Clawforce backend analytics endpoint. It collects data from all published posts belonging to the mission across Facebook, LinkedIn, Instagram, and Meta Ads.

It uses **task-ID-based authentication**: the backend looks up the active task in Firestore to resolve the correct `ownerId` server-side.

## Usage

This skill is designed to be called natively by the Taskforce runner. It accepts a JSON object via command line argument, file path, or `stdin`.

## Parameters

- **missionId** (string, required): The ID of the mission to analyze. If not provided, falls back to the `OPENCLAW_MISSION_ID` environment variable.
