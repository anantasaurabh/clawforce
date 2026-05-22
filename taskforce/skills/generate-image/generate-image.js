import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 1. Read input from Taskforce (Flexible: Arg > File > Stdin)
let rawInput = '';
if (process.argv[2]) {
  const arg = process.argv[2];
  if (fs.existsSync(arg)) {
    rawInput = fs.readFileSync(arg, 'utf8');
  } else {
    rawInput = arg;
  }
} else {
  try {
    rawInput = fs.readFileSync(0, 'utf8');
  } catch (e) {}
}

if (!rawInput || !rawInput.trim()) {
  console.log(JSON.stringify({ status: "error", message: "No input received." }));
  process.exit(1);
}

(async () => {
  try {
    const data = JSON.parse(rawInput);
    const params = data.params || {};
    const env = data.context?.env || {};

    const prompt = params.prompt;
    let aspectRatio = params.aspectRatio || '1:1';

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      console.log(JSON.stringify({ status: "error", message: "Missing or invalid prompt parameter." }));
      process.exit(1);
    }

    // Validate aspectRatio against allow-list
    const validRatios = ['1:1', '16:9', '9:16', '4:3', '3:4'];
    if (!validRatios.includes(aspectRatio)) {
      aspectRatio = '1:1'; // Fail-safe fallback
    }

    // Resolve workspace temp folder
    const tempDir = path.resolve(__dirname, '../../temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    // Verify temp folder path boundary
    const resolvedTempDir = path.resolve(tempDir);
    const taskforceDir = path.resolve(__dirname, '../..');
    if (!resolvedTempDir.startsWith(taskforceDir + path.sep)) {
      console.log(JSON.stringify({ status: "error", message: "Sandbox validation failed: Temp directory is outside the workspace boundary." }));
      process.exit(1);
    }

    // Determine credentials and model endpoint
    const openaiApiKey = env.OPENAI_API_KEY || process.env.OPENAI_API_KEY;
    const geminiApiKey = env.GEMINI_API_KEY || process.env.GEMINI_API_KEY;

    let base64Image = '';
    let mimeType = 'image/png';

    if (openaiApiKey && openaiApiKey.trim()) {
      // Use DALL-E 3
      // Map standard ratios to DALL-E 3 dimensions
      let dallESize = '1024x1024';
      if (aspectRatio === '16:9' || aspectRatio === '4:3') {
        dallESize = '1792x1024';
      } else if (aspectRatio === '9:16' || aspectRatio === '3:4') {
        dallESize = '1024x1792';
      }

      const response = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${openaiApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'dall-e-3',
          prompt: prompt,
          n: 1,
          size: dallESize,
          response_format: 'b64_json'
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`OpenAI DALL-E 3 API error (${response.status}): ${errorText}`);
      }

      const resJson = await response.json();
      if (!resJson.data || !resJson.data[0] || !resJson.data[0].b64_json) {
        throw new Error('Malformed OpenAI DALL-E 3 API response: missing base64 image data.');
      }

      base64Image = resJson.data[0].b64_json;
    } else if (geminiApiKey && geminiApiKey.trim()) {
      // Use Gemini Imagen 4
      const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-generate-001:predict`;
      
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'x-goog-api-key': geminiApiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          instances: [
            {
              prompt: prompt
            }
          ],
          parameters: {
            sampleCount: 1,
            aspectRatio: aspectRatio,
            outputMimeType: 'image/png'
          }
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Gemini Imagen 4 API error (${response.status}): ${errorText}`);
      }

      const resJson = await response.json();
      if (!resJson.predictions || !resJson.predictions[0] || !resJson.predictions[0].bytesBase64Encoded) {
        throw new Error('Malformed Gemini Imagen 4 API response: missing bytesBase64Encoded.');
      }

      base64Image = resJson.predictions[0].bytesBase64Encoded;
      mimeType = resJson.predictions[0].mimeType || 'image/png';
    } else {
      console.log(JSON.stringify({ status: "error", message: "No active API key (GEMINI_API_KEY or OPENAI_API_KEY) found in context." }));
      process.exit(1);
    }

    // Save image to sandbox
    const ext = mimeType === 'image/jpeg' || mimeType === 'image/jpg' ? '.jpg' : '.png';
    const filename = `img_gen_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const outputFilePath = path.join(resolvedTempDir, filename);

    // Write binary buffer
    const buffer = Buffer.from(base64Image, 'base64');
    fs.writeFileSync(outputFilePath, buffer);

    console.log(JSON.stringify({
      status: "success",
      localPath: outputFilePath,
      message: "Image generated successfully."
    }));
    process.exit(0);

  } catch (err) {
    console.log(JSON.stringify({ status: "error", message: "Image generation failed: " + err.message }));
    process.exit(1);
  }
})();
