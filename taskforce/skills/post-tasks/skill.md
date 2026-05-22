---
name: post-tasks
version: 2.0.0
description: Spawns mission tasks via the Clawforce backend.
metadata: {"clawdbot": {"emoji": "🔧", "requires": {"bins": ["node"]}}, "entrypoint": "node post-tasks.js"}
---

# Task Spawner

This skill allows agents to spawn multiple mission tasks via the Clawforce backend.

It uses **task-ID-based authentication** to securely resolve the owner and mission context server-side.

## Parameters

- **tasks** (array, required): An array of task objects to be spawned.
- **missionId** (string, optional): The ID of the parent mission. If not provided, tasks are created as standalone tasks.
- **silent** (boolean, optional): If true, spawns as silent tasks.
