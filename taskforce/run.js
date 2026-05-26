import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import { callLLM } from './llm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Resolve CLI arguments
const [,, agentId, sessionId, message] = process.argv;

if (!agentId || !message) {
  console.error('Usage: node run.js <agent-id> <session-id> <message>');
  process.exit(1);
}

process.env.AGENT_ID = agentId;

// Load global configuration
const globalConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

// Load Agent configurations and SOUL.md
const agentDir = path.join(__dirname, 'agents', agentId);
if (!fs.existsSync(agentDir)) {
  console.log(JSON.stringify({ status: "error", message: `Agent directory not found for: ${agentId}` }));
  process.exit(1);
}

const agentConfigPath = path.join(agentDir, 'config.json');
const agentConfig = fs.existsSync(agentConfigPath) 
  ? JSON.parse(fs.readFileSync(agentConfigPath, 'utf8'))
  : {};

if (agentConfig.imageGenerationModel) {
  process.env.IMAGE_GENERATOR_MODEL = agentConfig.imageGenerationModel;
}
if (agentConfig.imageGenerationProvider) {
  process.env.IMAGE_GENERATOR_PROVIDER = agentConfig.imageGenerationProvider;
}

const soulPath = path.join(agentDir, 'soul.md');
if (!fs.existsSync(soulPath)) {
  console.log(JSON.stringify({ status: "error", message: `SOUL.md not found for agent: ${agentId}` }));
  process.exit(1);
}
let soul = fs.readFileSync(soulPath, 'utf8');

// Substitute environmental variables placeholders like ${process.env.VAR} or ${VAR}
soul = soul.replace(/\${process\.env\.([a-zA-Z0-9_]+)}/g, (_, key) => {
  return process.env[key] !== undefined ? process.env[key] : '';
});
soul = soul.replace(/\${([a-zA-Z0-9_]+)}/g, (_, key) => {
  return process.env[key] !== undefined ? process.env[key] : '';
});

// Fetch and inject resolved brand guidelines, visual style, and target audience (ICP)
const backendUrl = process.env.CLAWFORCE_BACKEND_URL;
const companyId = process.env.COMPANY_ID;
const token = process.env.TOKEN;

if (backendUrl && companyId) {
  try {
    const tokenParam = token ? `?token=${token}` : '';
    console.error(`[run.js] Pre-fetching brand, visuals, and ICP context for company ${companyId}...`);
    
    // Fetch Visual Style
    const visualsRes = await fetch(`${backendUrl.replace(/\/$/, '')}/visuals/${companyId}${tokenParam}`).catch(() => null);
    let visualsText = '';
    if (visualsRes && visualsRes.ok) {
      const data = await visualsRes.json().catch(() => null);
      if (data && data.imageGuidelines) visualsText = data.imageGuidelines;
    }

    // Fetch Brand Voice
    const brandRes = await fetch(`${backendUrl.replace(/\/$/, '')}/brand/${companyId}${tokenParam}`).catch(() => null);
    let brandText = '';
    if (brandRes && brandRes.ok) {
      const data = await brandRes.json().catch(() => null);
      if (data && data.brandInfo) brandText = data.brandInfo;
    }

    // Fetch Target Audience (ICP)
    const icpRes = await fetch(`${backendUrl.replace(/\/$/, '')}/icp/${companyId}${tokenParam}`).catch(() => null);
    let icpText = '';
    if (icpRes && icpRes.ok) {
      const data = await icpRes.json().catch(() => null);
      if (data && data.icp) icpText = data.icp;
    }

    let resolvedContext = '\n\n## Injected Brand, Visual, & Target Audience Context\n';
    if (visualsText) {
      resolvedContext += `### Injected Brand Visual Style Guidelines\n${visualsText}\n\n`;
    }
    if (brandText) {
      resolvedContext += `### Injected Brand Voice Guidelines\n${brandText}\n\n`;
    }
    if (icpText) {
      resolvedContext += `### Injected Target Audience (ICP) Guidelines\n${icpText}\n\n`;
    }
    soul += resolvedContext;
    console.error(`[run.js] Context successfully injected into agent system prompt!`);
  } catch (err) {
    console.error(`[Warning] Failed to resolve brand context: ${err.message}`);
  }
}

// Dynamic Environment Context Injection (ensures the LLM has exact values for scheduling/targets)
const environmentContextKeys = [
  'CURRENT_TIME', 'USER_ID', 'COMPANY_ID',
  'LINKEDIN_PAGE_URN', 'LINKEDIN_PERSONAL_INFO',
  'FACEBOOK_PAGE_LIST', 'INSTAGRAM_PAGE_LIST',
  'TARGET_FACEBOOK_PAGE', 'TARGET_INSTAGRAM_PAGE', 'TARGET_LINKEDIN_PAGE',
  'TARGET_META_AD_ACCOUNT', 'META_AD_AUTOMATION_ACCOUNT_LIST'
];

let contextBlock = '\n\n## Injected System Environment & Context\n';
for (const key of environmentContextKeys) {
  if (process.env[key] !== undefined) {
    contextBlock += `- **${key}**: \`${process.env[key]}\`\n`;
  }
}
soul += contextBlock;

// Resolve model overrides and variables
const providerId = agentConfig.provider || globalConfig.defaults.provider;
const modelName = agentConfig.model || globalConfig.defaults.model;
const temperature = agentConfig.temperature ?? globalConfig.defaults.temperature;

// 1. Dynamic Tool Generation from skill.md definitions
const tools = [];
if (agentConfig.skills && Array.isArray(agentConfig.skills)) {
  for (const skillId of agentConfig.skills) {
    const skillMdPath = path.join(__dirname, 'skills', skillId, 'skill.md');
    if (fs.existsSync(skillMdPath)) {
      try {
        const toolObj = parseSkillToTool(skillId, skillMdPath);
        tools.push(toolObj);
      } catch (err) {
        console.error(`[Warning] Failed to parse skill "${skillId}": ${err.message}`);
      }
    }
  }
}

// 2. Build Chat Messages Context
const messages = [
  { role: 'system', content: soul },
  { role: 'user', content: message }
];

/**
 * Parses a skill.md file to convert its frontmatter and parameters section to an OpenAI tool definition
 */
function parseSkillToTool(skillId, filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  
  // Extract description from frontmatter
  let description = `Execute the skill ${skillId}`;
  const frontmatterMatch = content.match(/^---\r?\n([\s\S]+?)\r?\n---/);
  if (frontmatterMatch) {
    const lines = frontmatterMatch[1].split('\n');
    for (const line of lines) {
      if (line.trim().startsWith('description:')) {
        description = line.replace('description:', '').trim().replace(/^['"]|['"]$/g, '');
      }
    }
  }

  const parameters = {
    type: 'object',
    properties: {},
    required: []
  };

  const lines = content.split('\n');
  let inParamsSection = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.toLowerCase().includes('# parameters')) {
      inParamsSection = true;
      continue;
    }
    if (inParamsSection && trimmed.startsWith('#') && !trimmed.toLowerCase().includes('parameters')) {
      break; // End parameters section at next header
    }

    if (inParamsSection) {
      // Matches: - **plan** (string, required): The strategic plan...
      const match = trimmed.match(/^-\s+\*\*([a-zA-Z0-9_]+)\*\*\s*\(([^,)]+)(?:,\s*(required|optional))?\):\s*(.+)/i);
      if (match) {
        const name = match[1];
        const rawType = match[2].trim().toLowerCase();
        const requiredStr = (match[3] || 'optional').trim().toLowerCase();
        const desc = match[4].trim();

        let type = 'string';
        if (rawType === 'array') type = 'array';
        else if (rawType === 'boolean') type = 'boolean';
        else if (rawType === 'number' || rawType === 'integer') type = 'number';
        else if (rawType === 'object') type = 'object';

        parameters.properties[name] = {
          type: type,
          description: desc
        };

        if (requiredStr === 'required') {
          parameters.required.push(name);
        }
      }
    }
  }

  return {
    type: 'function',
    function: {
      name: skillId,
      description: description,
      parameters: parameters
    }
  };
}

/**
 * Spawns a skill subprocess and runs its entrypoint JS script, passing payload via stdin
 */
async function executeSkill(skillId, argumentsObj) {
  return new Promise((resolve) => {
    const skillDir = path.join(__dirname, 'skills', skillId);
    if (!fs.existsSync(skillDir)) {
      resolve({ status: 'error', message: `Skill directory not found for: ${skillId}` });
      return;
    }

    const skillMdPath = path.join(skillDir, 'skill.md');
    let entrypoint = `node ${skillId}.js`;

    if (fs.existsSync(skillMdPath)) {
      const content = fs.readFileSync(skillMdPath, 'utf8');
      const entrypointMatch = content.match(/"entrypoint":\s*"([^"]+)"/);
      if (entrypointMatch) {
        entrypoint = entrypointMatch[1];
      }
    }

    const commandParts = entrypoint.split(' ');
    const command = commandParts[0];
    const args = [...commandParts.slice(1)];

    const payload = {
      params: argumentsObj,
      context: {
        env: process.env
      }
    };

    const child = spawn(command, args, {
      cwd: skillDir,
      env: process.env,
      shell: false
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });

    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });

    child.on('error', (err) => {
      resolve({ status: 'error', message: `Failed to execute skill process: ${err.message}` });
    });

    child.on('close', (code) => {
      if (stderr) {
        process.stderr.write(`[Skill ${skillId} System Log] ${stderr}\n`);
      }
      try {
        const jsonOutput = JSON.parse(stdout.trim());
        resolve(jsonOutput);
      } catch (e) {
        resolve({
          status: code === 0 ? 'success' : 'error',
          rawOutput: stdout.trim(),
          message: stdout.trim() || `Skill exited with status ${code}`
        });
      }
    });

    child.stdin.write(JSON.stringify(payload) + '\n');
    child.stdin.end();
  });
}

// 3. Execution Loop Management
async function runLoop() {
  let keepRunning = true;
  const totalUsage = {
    prompt_tokens: 0,
    completion_tokens: 0,
    total_tokens: 0
  };

  while (keepRunning) {
    try {
      const payload = {
        model: modelName,
        messages: messages,
        temperature: temperature
      };

      if (tools.length > 0) {
        payload.tools = tools;
      }

      const response = await callLLM(providerId, payload);
      
      // Track LLM token usage
      if (response.usage) {
        totalUsage.prompt_tokens += response.usage.prompt_tokens || 0;
        totalUsage.completion_tokens += response.usage.completion_tokens || 0;
        totalUsage.total_tokens += response.usage.total_tokens || 0;
      }

      const choice = response.choices[0];
      const assistantMessage = choice.message;

      // Crucial: Push the model's message to context list to maintain chat history
      messages.push(assistantMessage);

      // Handle function calling
      if (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
        for (const toolCall of assistantMessage.tool_calls) {
          const toolName = toolCall.function.name;
          let toolArgs = {};
          try {
            toolArgs = JSON.parse(toolCall.function.arguments);
          } catch (e) {
            // Sometime models return malformed arguments
          }

          process.stdout.write(`\n[Agent Call] Executing skill "${toolName}" with arguments:\n${JSON.stringify(toolArgs, null, 2)}\n`);
          const result = await executeSkill(toolName, toolArgs);

          // Sometime a skill generates output (e.g. plan_doc) which we should print on stdout
          // so mission_runner can intercept it directly
          if (result && typeof result === 'object' && result.plan_doc) {
             console.log(JSON.stringify(result));
          }

          // Push the tool output back into the message history
          messages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            name: toolName,
            content: JSON.stringify(result)
          });
        }
      } else {
        // Output final text response and terminate loop
        const finalContent = assistantMessage.content;
        if (!finalContent || finalContent.trim() === '' || finalContent.trim() === 'null') {
          throw new Error("Agent returned an empty or null response without executing any actions.");
        }
        console.log(finalContent);
        keepRunning = false;
        
        // Print the accumulated token usage as a structured output
        console.log(JSON.stringify({
          status: "success",
          type: "token_usage",
          usage: totalUsage
        }));
      }

    } catch (err) {
      console.log(JSON.stringify({ status: "error", message: `Agent loop crashed: ${err.message}` }));
      keepRunning = false;
      process.exit(1);
    }
  }
}

runLoop();
