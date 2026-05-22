# **Product Requirement Document (PRD): Claw Mission Control**

**Version:** 2.0.0 **Status:** Under Active Development **Role:** AI Agent Orchestration & Multi-Tenant Management Layer

## **1. Executive Summary**

Claw Mission Control (CMC) is a high-level administrative and operational dashboard designed to manage, provision, and monitor AI agents powered by the native, lightweight **Taskforce** framework. It bridges the gap between raw CLI executions and a professional enterprise-grade platform by providing multi-user management, agent packaging, and real-time task monitoring. The system operates as a specialized Project Management (PM) tool where AI agents act as "Personnel" executing specific "Operations."

---

## **2. Target Personas**

* **SuperAdmin:** The platform owner who manages the ecosystem (Users, Agent Definitions, Packages, and Categories). Responsible for onboarding "Personnel Identities" and assigning "Operative Tiers."  
* **Operator (User):** The end-user who deploys agents to solve specific tasks within their assigned package limits and interacts with agents via command execution and comments.

---

## **3. Functional Requirements**

### **3.1 SuperAdmin Management (Control Plane)**

* **User Identity Management:**  
  * Create, update, and suspend "Personnel Identities."  
  * View "Last Seen" metrics and active session monitoring.  
* **Agent Registry:**  
  * Define master agents with specific protocols (e.g., Marketing, DevOps, Security).  
  * Configure metadata: Icons, Descriptions, and Category tags.  
* **Category & Package Logic:**  
  * Group agents into functional domains (Creative, Analytics, etc.).  
  * Create "Operative Tiers" (Standard Analyst, Elite Operative, Legacy Admin) that dictate which agents a user can access.

### **3.2 Operator Interface (Operational Plane)**

* **Taskforce (Agent Hub):**  
  * A grid-based "Taskforce" view of all available agents.  
  * **Configuration State:** Indicators for agents requiring setup (e.g., "Configuration Required" for API keys).  
  * **Tier Constraints:** "Upgrade to Unlock" overlays for premium infrastructure protocols.  
* **Agent Detail & Tasking:**  
  * View performance metrics and historical system logs for specific agents.  
  * Launch "New Operations" with specific parameters.  
* **Operational History (Taskboard):**  
  * Real-time list of all tasks (`#OP-XXXX`) with status tracking (`In Progress`, `Completed`, `Enqueued`, `Waiting Input`).  
  * Duration tracking and date-time stamping for every execution.

### **3.3 Human-in-the-Loop (Guardrails)**

* **Interaction Interface:**  
  * A dedicated chat/comment sidebar where agents provide diagnostic checks and request resource authorization.  
  * User input field to send direct "Type a message or command..." strings to the running agent.  
* **System Logs Tab:** Parallel view for raw technical command execution logs.  
  * Ability to "Pause Task Execution" or "Terminate" during critical failures.

---

## **4. Native Agent Invocation Workflow (Taskforce)**

The system uses an asynchronous "Signal & Stream" architecture to invoke native Taskforce agents without blocking the UI.

```
+------------------+     Firestore "Planning" / "Approved"     +------------------------+
|  React Frontend  | ========================================> |  run_mission.js        |
+------------------+                                           +------------------------+
                                                                            || Spawns
                                                                            \/
+------------------+           OpenAI-Compatible API           +------------------------+
| LLM Provider     | <======================================== |  run.js (Core Loop)   |
| (Gemini/OpenAI)  |                                           +------------------------+
+------------------+                                                    || Stdin / Stdout
                                                                        \/
                                                               +------------------------+
                                                               |  Custom Skill Scripts  |
                                                               |  (post-plan, etc.)     |
                                                               +------------------------+
```

1. **Instruction Dispatch:** When a user clicks "Create Task," the React frontend creates a new document in the `tasks` or `missions` collection with status `enqueued` / `Planning`.  
2. **Orchestration Trigger:** The `taskforce/run_mission.js` backend listener detects the new event. It retrieves the user's authorizations (e.g., API keys) from the secure Firestore path and merges them into the system environment.  
3. **Engine Invocation:** The runner spawns `node taskforce/run.js` passing the active agent ID and final objective.  
4. **Execution Loop:** `run.js` loads the agent's `soul.md` system prompt, dynamically formats parameters of allowed skills inside `skills/` into tool function schemas, and executes conversation completion loops using the unified API client.
5. **Telemetry Streaming:** STDOUT (logs) and agent updates are parsed and streamed directly into Firestore `logs` and `comments` sub-collections in real-time.  
6. **State Transitions & Self-Healing:** The runner updates the status of the task to `in-progress` or `WaitingApproval`. If skill triggers fail, the runner's self-healing fallback parses stdout to extract strategic plans, ensuring a robust execution.
