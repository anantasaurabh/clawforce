# Clawforce HQ: AI Agent Project Guide

This document provides a concise overview of the Clawforce HQ project architecture to help AI agents navigate and contribute to the codebase effectively.

## 1. Project Architecture (The 4 Pillars)

### I. Main Frontend (`/src`)
- **Role**: The primary user interface for Superadmins and Operators.
- **Capabilities**:
    - **Superadmin**: Manage users (Personnel Identities), agent definitions, and system packages.
    - **Operator**: Create tasks, manage missions via the "Command Center," and monitor agent activity.
- **Tech Stack**: React, Vite, Tailwind CSS (via `src/index.css` tokens).
- **Data Layer**: Real-time interaction with Firestore for record maintenance (tasks, logs, comments).

### II. Backend Service (`/backend`)
- **Role**: Acts as the security and orchestration layer.
- **Capabilities**:
    - Provides authorization services for agents.
    - Serves as the bridge between the **Runner** and the **Frontend**.
    - Handles complex logic like cron scheduling for social media posts.
- **Key Files**: `backend/server.js`, `taskforce/execute-scheduled-tasks.js`.

### III. Runner (`/runner`)
- **Role**: The execution engine that interacts with the AI framework.
- **Capabilities**:
    - Monitors Firestore for new `enqueued` tasks.
    - Delegates task execution to the **OpenClaw** engine.
    - Captures STDOUT/logs from agents and forwards them to the Backend/Firestore.
- **Note**: In production, the runner typically resides on the same VPS as the OpenClaw server but may be separate from the HQ Frontend/Backend VPS.

### IV. Agents & Skills (`/agents`)
- **Role**: The actual "intelligence" performing the work.
- **Components**:
    - **Agents**: OpenClaw-based AI entities (e.g., `facebook-manager`, `linkedin-manager`) defined by `SOUL.md`.
    - **Skills**: Atomic capabilities (e.g., `post-to-facebook`, `batch-schedule-posts`) located in `agents/skills/`.
- **Logic**: Agents use skills to fulfill task objectives defined in the Frontend.

## 2. Typical Task Workflow

1. **Frontend**: User creates a task $\rightarrow$ Firestore document created in `tasks` with status `enqueued`.
2. **Runner**: Detects `enqueued` task $\rightarrow$ Invokes OpenClaw agent with provided parameters.
3. **Agent**: Reads its `SOUL.md` $\rightarrow$ Selects appropriate **Skills** $\rightarrow$ Executes logic.
4. **Skills**: Perform actions (API calls, data processing) $\rightarrow$ Return results to Agent.
5. **Runner**: Streams logs/comments to Firestore $\rightarrow$ Updates task status to `completed` or `failed`.
6. **Frontend**: UI updates in real-time via Firestore `onSnapshot` listeners.

## 3. Directory Map

| Path | Description |
| :--- | :--- |
| `/src` | Frontend React source code. |
| `/backend` | Node.js backend services and API. |
| `/runner` | Task execution and relay logic. |
| `/agents` | Agent definitions and OpenClaw skills. |
| `/docs` | Documentation and architecture specs. |

## 4. Development Rules
- **Database**: All Firestore interactions should use `src/services/firestore.js` or `src/firebase.js`.
- **Styling**: Adhere to the design system in `src/index.css`.
- **Git**: Use conventional commits and atomic changes.
- **Distributed System**: Always remember that Backend, Runner, and OpenClaw services may be distributed across different environments/VPS.
