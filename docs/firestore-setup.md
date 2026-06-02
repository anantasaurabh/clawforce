# **Claw Mission Control: Firestore Database Schema**

This document defines the complete NoSQL structure for the Claw Mission Control platform. All paths are prefixed with `/artifacts/clwhq-001/`.

## **1. Global Registry (`public/data/`)**

This path contains shared data managed by the SuperAdmin and operational data for the platform.

### **1.1 `users` Collection**
* **Document ID:** User's Firebase UID
* **Fields:**
    * `displayName`: (string) Operative's full name.
    * `email`: (string) Operative's email.
    * `role`: (string) `admin` or `operator`.
    * `status`: (string) `active` or `suspended`.
    * `packageId`: (string) ID of the assigned package.
    * `avatar`: (string) URL or initials.
    * `createdAt`: (timestamp)
    * `lastSeen`: (timestamp)

### **1.2 `agents` Collection**
* **Document ID:** Unique Agent Slug (e.g., `market-researcher`)
* **Fields:**
    * `name`, `description`, `category`, `tier`, `icon`.
    * `status`: (string) Optional. `published` or `unpublished`. Defaults to `published`.
    * `configFields`: (array) Custom configuration schema `{ label, slug, type, hint }`.
    * `releaseStatus`: (string) Optional. Custom coming soon or release status label (e.g., "Coming Soon", "Releasing this Friday").


### **1.3 `packages` Collection**
* **Fields:** `name`, `allowedAgentIds` (array), `maxConcurrentTasks` (number), `maxStorageMB` (number, default: 500).

### **1.4 `categories` Collection**
* **Fields:** `label`, `color`.

### **1.5 `tasks` & `silent_tasks` Collections**
Both collections share the same schema. `silent_tasks` are used for background processing.
* **Document ID:** Auto-generated or `OP-XXXXXX`
* **Fields:**
    * `title`, `description`, `agentId`, `ownerId`.
    * `status`: `enqueued`, `in-progress`, `waiting`, `completed`, `failed`.
    * `progress`: (number) 0-100.
    * `startTime`, `endTime`, `updatedAt`, `exitCode`.
    * `metadata`: (map) e.g., `{ parent_mission_id, isSilent }`.
* **Sub-collection: `comments`**
    * `role`: `user` or `agent`.
    * `authorName`, `content`, `timestamp`.
* **Sub-collection: `logs`**
    * `type`: `stdout` or `stderr`.
    * `content`: (string) Raw output.
    * `timestamp`: (timestamp).

### **1.6 `pending_posts` Collection**
Used for scheduled social media content.
* **Fields:**
    * `content`, `mediaUrl`, `agentId`, `ownerId`.
    * `taskId`: (string) Optional. ID of the task that created this post.
    * `parent_mission_id`: (string) Optional. ID of the mission this post belongs to.
    * `status`: `pending`, `approved`, `completed`, `failed`.
    * `scheduledAt`, `publishedAt`, `updatedAt`, `lastError`.
    * `targetUrn`, `targetName`, `targetPic`.
    * `isMediaPending`: (boolean) True if waiting for image generation.
    * `isGenerated`: (boolean) True if media was AI generated.

### **1.7 `missions` Collection**
High-level groupings of multiple tasks.
* **Fields:**
    * `title`, `ownerId`, `status`, `progress`.
    * `plan_doc`: (string) The mission's plan/strategy.
    * `tasksSpawned`: (boolean).
    * `tab_slug`, `tab_id`: References to the Command Center module.
    * `approvePlanBeforeLaunch`: (boolean).
    * `analytics_report`: (string) Optional. AI-generated markdown analytics report.
    * `analytics_metrics`: (map) Optional. Cached aggregated metrics (reach, engagement, CTR, post count, platforms).
    * `lastAnalyzedAt`: (timestamp) Optional. When the analytics report was last generated.
* **Sub-collections:** `comments`, `logs` (same schema as tasks).

### **1.8 `globalVars` Collection**
* **Document ID:** `settings`
* **Fields:** Dynamic map of system-wide variables.

### **1.9 System Metadata**
* **`authGroups`**: Grouping metadata for providers.
* **`authApps`**: Registered OAuth applications.
* **`commanders`**: Tabs/modules for the Command Center.

### **1.10 `token_metrics` Collection**
Aggregates prompt, completion, and total tokens per user per day.
* **Document ID:** `{userId}_{YYYY-MM-DD}`
* **Fields:**
    * `userId`: (string) User's UID.
    * `dateStr`: (string) Date string in `YYYY-MM-DD` format.
    * `date`: (timestamp) Server timestamp of the latest increment.
    * `promptTokens`: (number) Total prompt tokens used on this day.
    * `completionTokens`: (number) Total completion tokens used on this day.
    * `totalTokens`: (number) Combined tokens used on this day.
    * `taskCount`: (number) Total tasks completed on this day.

---

## **2. User Configuration (`userConfigs/{userId}/`)**

### **2.1 Root Document `{userId}`**
Stores high-level user-specific state.
* **Fields:**
    * `sharedParameters`: (map) Global variables for the user's agents.
    * `companyInfo`: (string) Brand/Company context.
    * `icp`: (string) Ideal Customer Profile data.
    * `companyId`: (string) Defaults to `userId`.
    * `globalReviewToken`: (string) Secure token for backend-to-frontend communication.
    * `targetFacebookPage`: (string) Selected target Facebook Page(s).
    * `targetInstagramPage`: (string) Selected target Instagram Business Account(s).
    * `targetLinkedInPage`: (string) Selected target LinkedIn Page(s)/Profile(s).
    * `targetMetaAdAccount`: (string) Selected target Meta Ad Account.


### **2.2 `agentSettings` Sub-collection**
* **Document ID:** Agent Slug
* **Fields:**
    * `isConfigured`: (boolean).
    * `reviewSecretToken`: (string) Agent-specific access token.
    * `updatedAt`: (timestamp).
    * *Plus agent-specific keys (e.g., `OPENAI_API_KEY`).*

---

## **3. User Authorizations (`userAuthorizations/{userId}/providers/`)**

* **Document ID:** Provider Slug (e.g., `facebook`, `linkedin_social`, `linkedin_page_data_analytics`, `linkedin_member_data_analytics`).
* **Fields:**
    * `credentials`: (map) OAuth tokens (access, refresh), expires_at, URNs.
    * `authMetadata`: (map) `{ provider, lastAuth }`.
    * `updatedAt`: (timestamp).

---

## **4. Performance Metrics Cache (`metricsCache/`)**

* **Path:** `/artifacts/clwhq-001/metricsCache/`
* **Document ID:** SHA-256 hash of `{provider, timeRange, targetId, userId, startDate, endDate}`
* **Fields:**
    * `metrics`: (map) The cached metrics payload returned by the provider.
    * `lastFetched`: (number) Epoch timestamp in milliseconds indicating when the metrics were fetched from the Graph/REST API.
    * `provider`: (string) The provider ID (e.g. `facebook`, `linkedin_social`).
    * `userId`: (string) The UID of the user who requested the metrics.
    * `targetId`: (string) Optional. The specific sub-account or page ID.
    * `timeRange`: (string) e.g. `7d`, `30d`, `90d`, `custom`.
    * `startDate`: (string) Optional. Custom range start date.
    * `endDate`: (string) Optional. Custom range end date.

