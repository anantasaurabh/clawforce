# Backend Architecture Walkthrough

This document provides a comprehensive overview of the Clawforce HQ Backend, focusing on OAuth integrations, the Centralized Review System, and the integration APIs designed for Taskforce agent skills.

## Core Stack
- **Runtime**: Node.js (ESM)
- **Framework**: Express.js
- **Database**: Firebase Firestore (via `firebase-admin`)
- **Authentication**: Custom Secret Tokens (Global and Agent-specific)

---

## 1. OAuth Workflow
The backend handles OAuth2.0 authorization flows for various provider integrations (e.g., LinkedIn, Facebook, etc.).

- **Initiate Route**: `GET /auth/:provider`
- **Callback Route**: `GET /auth/:provider/callback`
- **Logic**:
  1. Decodes the `state` parameter to identify the `userId` and `agentId`.
  2. Exchanges the authorization `code` for an access token.
  3. Saves credentials to Firestore at `artifacts/clwhq-001/userAuthorizations/{userId}/providers/{provider}`.
  4. Redirects the user back to the HQ frontend.

---

## 2. Centralized Review System
We have implemented a "Command Center" review architecture to manage post approvals, edits, and deletions across all services before publication.

### Key Components
- **Dashboard (`/review`)**: A central hub served via HTML views. It displays pending counts for all services.
- **Service Views (`/review/:agentId`)**: Modular HTML files for specific agents (e.g., `/review/linkedin-manager`).
- **Security Middleware**: `validateReviewToken` ensures that all requests to the review system are authorized.

### Authentication Strategy
1. **Global Review Token**: A single token stored in the user's root config (`userConfigs/{userId}`). This allows seamless navigation across all agents in the dashboard.
2. **Agent Secret Token**: A legacy/fallback token stored in `userConfigs/{userId}/agentSettings/{agentId}`.

### Standard Review API Endpoints (Token-Authorized)
- `GET /api/review/stats`: Aggregates "pending" post counts from the `pending_posts` collection, grouped by `agentId`.
- `GET /api/:agentId/posts`: Fetches posts for a specific agent with optional status filtering.
- `POST /api/:agentId/approve`: Handles approval or rejection of a post.
- `POST /api/:agentId/delete`: Deletes a pending post.
- `POST /api/:agentId/batch-delete`: Bulk deletes a list of posts.
- `POST /api/:agentId/update`: Allows editing content, media, and scheduling.
- `POST /api/:agentId/create`: Enables manual drafting of new posts.
- `POST /api/posts/batch-create`: Enables bulk creation of posts for any agent in a single request.

---

## 3. Agent & Taskforce Skill Integration APIs (`*-by-task`)
To support secure, decoupled agent operations, the backend provides dedicated endpoints for the **Taskforce** runner and its skills. These endpoints validate operations using standard task parameters and secure back-channel updates.

### A. Mission & Planning APIs
- **`/api/missions/post-plan-by-task` [POST]**
  - **Purpose**: Used by the `post-plan` skill to post a generated strategic plan to Firestore.
  - **Payload**:
    ```json
    {
      "taskId": "OP-XXXXXX",
      "plan": "## Strategic Plan\n..."
    }
    ```
- **`/api/missions/post-tasks-by-task` [POST]**
  - **Purpose**: Used by the `post-tasks` skill to dynamically spawn sub-tasks in Firestore under a parent mission.
  - **Payload**:
    ```json
    {
      "taskId": "OP-XXXXXX",
      "tasks": [
        { "title": "Draft content", "agentId": "linkedin-manager" }
      ]
    }
    ```

### B. Social Media Scheduling APIs
- **`/api/posts/batch-create-by-task` [POST]**
  - **Purpose**: Allows agents (e.g., via the `batch-schedule-posts` skill) to create pending posts directly in Firestore without interactive user tokens.
- **`/api/posts/update-by-task` [POST]**
  - **Purpose**: Updates pending posts created by an agent.
- **`/api/linkedin/post-by-task` [POST]**
  - **Purpose**: Directly handles posting to LinkedIn on behalf of a user using their authorized OAuth credentials.

### C. Context & Profile Update APIs
- **`/api/user/update-config-by-task` [POST]**
  - **Purpose**: Updates general user configurations (brand identity, preferences) directly from an agent task.
- **`/api/user/update-icp-by-task` [POST]**
  - **Purpose**: Updates the Ideal Customer Profile (ICP) for the user's account.

---

## 4. Context Retrieval APIs
These public-facing retrieve endpoints are called by agents during initialization to load company context, brand standards, and customer profiles:
- `GET /icp/:companyId`: Fetches the customer profile.
- `GET /brand/:companyId`: Fetches the brand guidelines and copy standards.
- `GET /visuals/:companyId`: Fetches brand typography and color guides.
- `GET /identity/:companyId`: Fetches the company identity document.
