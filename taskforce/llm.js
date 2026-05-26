import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load global configuration
const configPath = path.join(__dirname, 'config.json');
const globalConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

/**
 * Invokes standard chat completions API for the configured provider.
 * Supports OpenAI, Google Gemini (via OpenAI endpoint), and OpenRouter.
 *
 * @param {string} providerId - 'google', 'openai', or 'openrouter'
 * @param {Object} payload - Standard chat completion request body (model, messages, tools, etc.)
 * @returns {Promise<Object>} The standard OpenAI-compatible chat completion response
 */
export async function callLLM(providerId, payload) {
  const provider = globalConfig.providers[providerId];
  if (!provider) {
    throw new Error(`Unknown LLM provider: "${providerId}". Valid providers: ${Object.keys(globalConfig.providers).join(', ')}`);
  }

  const apiKey = process.env[provider.apiKeyEnv];
  if (!apiKey) {
    throw new Error(`Environment variable "${provider.apiKeyEnv}" is not defined for provider "${providerId}"!`);
  }

  const url = `${provider.baseURL.replace(/\/$/, '')}/chat/completions`;

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`
  };

  // Add specific headers for OpenRouter if needed
  if (providerId === 'openrouter') {
    headers['HTTP-Referer'] = 'https://clawforce.altovation.in';
    headers['X-Title'] = 'Clawforce Taskforce';
  }

  const finalPayload = { ...payload };
  if (providerId === 'google' && typeof finalPayload.model === 'string' && finalPayload.model.startsWith('google/')) {
    finalPayload.model = finalPayload.model.replace(/^google\//i, '');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: headers,
    body: JSON.stringify(finalPayload)
  });

  if (!response.ok) {
    let errorDetail = '';
    try {
      errorDetail = await response.text();
    } catch (e) {
      errorDetail = response.statusText;
    }
    throw new Error(`LLM provider "${providerId}" API error (${response.status}): ${errorDetail}`);
  }

  return response.json();
}
