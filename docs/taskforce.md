# Taskforce: Native Agent & Skills Orchestration Framework

**Taskforce** is the native, lightweight, and zero-dependency AI Agent runner for Clawforce HQ. It replaces heavy external orchestration layers (like OpenClaw) with a portable, data-driven, and highly robust execution engine designed to run inside the repository or easily decouple onto a standalone VPS.

---

## 1. Directory Structure

The framework is entirely contained within the `/taskforce` folder:

```
taskforce/
├── config.json                        # Global LLM settings & provider endpoints
├── llm.js                             # Native HTTP-based unified chat completions client
├── run.js                             # Core Agent Loop (tool parsing & prompt execution)
├── run_mission.js                     # Firestore listener & process orchestration runner
├── agents/                            # Registered Agent Personas
│   └── online-marketing-orchestrator/
│       ├── config.json                # Local agent settings & model overrides
│       └── soul.md                    # System instructions / prompt
└── skills/                            # Atomic skill tools available to agents
    ├── post-plan/
    │   ├── skill.md                   # Markdown schema & parameter definition
    │   └── post-plan.js               # Node.js executable script
    └── post-tasks/
        ├── skill.md
        └── post-tasks.js
```

---

## 2. Dynamic Tool/Skill Parser

Taskforce uses an elegant, regex-based Markdown skill parser in `run.js`. Instead of verbose JSON schemas, custom skills are defined using simple, readable lists inside `skill.md` files:

```markdown
### Parameters
- **plan** (string, required): The detailed markdown strategic plan for the mission.
- **budget** (number, optional): The allocated budget cap.
```

The parser automatically converts this markdown list into standard OpenAI-compatible tool definitions:
- Parses variable name, type (string, number, boolean), requirement status (`required` / `optional`), and description.
- Automatically exposes these tools to the LLM during the execution loop.

---

## 3. Provider Configurations (`config.json`)

Taskforce supports Google Gemini, OpenAI, and OpenRouter under a unified API configuration. Google Gemini is configured via its native OpenAI-compatible mapping endpoint.

### Global Configuration (`taskforce/config.json`)
```json
{
  "providers": {
    "google": {
      "baseURL": "https://generativelanguage.googleapis.com/v1beta/openai",
      "defaultModel": "google/gemini-2.5-flash"
    },
    "openai": {
      "baseURL": "https://api.openai.com/v1",
      "defaultModel": "gpt-4o"
    },
    "openrouter": {
      "baseURL": "https://openrouter.ai/api/v1",
      "defaultModel": "google/gemini-2.5-flash"
    }
  },
  "defaultProvider": "google"
}
```

### Agent Overrides (`taskforce/agents/<agent-id>/config.json`)
Agents can override models or parameters:
```json
{
  "provider": "google",
  "model": "google/gemini-2.5-pro",
  "temperature": 0.2
}
```

---

## 4. Operational Scripts & Execution

### A. Manual Execution (CLI)
You can invoke any agent directly from the terminal for debugging:

```bash
# Execute a task objective
node taskforce/run.js --agent online-marketing-orchestrator --objective "Create a social media content strategy for clawforce"

# Run a task inside a mock mission context
node taskforce/run.js --agent online-marketing-orchestrator --mission OP-123456 --objective "Draft a strategic plan"
```

### B. Daemon Listener
The daemon runner listens to Firestore in real-time, locks tasks, dynamically pulls API credentials from authorized user settings, and spawns the core loop:

```bash
# Start listening to active Firestore tasks
node taskforce/run_mission.js
```

---

## 5. Adding New Agents & Skills

### A. How to Add a New Agent
1. Create a folder in `taskforce/agents/` matching the agent's slug (e.g., `facebook-manager`).
2. Add a `soul.md` file specifying the agent's identity, tone, system instructions, and boundaries.
3. (Optional) Add a `config.json` file if the agent requires a specific model override.

### B. How to Add a New Skill
1. Create a folder in `taskforce/skills/` matching the skill's slug (e.g., `generate-image`).
2. Add a `skill.md` file following the template below:
   ```markdown
   # Skill: generate-image
   
   Generate a high-fidelity image using the visual standards of the user.
   
   ## Parameters
   - **prompt** (string, required): The prompt for image generation.
   - **aspectRatio** (string, optional): Aspect ratio e.g. "16:9".
   ```
3. Add a JavaScript file `generate-image.js` in that folder. It will receive parameters as standard arguments or environment variables and perform the task. Use `console.log()` to return output to the agent.
