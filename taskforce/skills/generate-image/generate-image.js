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
    const refImageUrl = params.refImageUrl || env.REF_IMAGE_URL || process.env.REF_IMAGE_URL || '';

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      console.log(JSON.stringify({ status: "error", message: "Missing or invalid prompt parameter." }));
      process.exit(1);
    }

    // Validate aspectRatio against allow-list (including Instagram's optimal 4:5 vertical portrait ratio)
    const validRatios = ['1:1', '16:9', '9:16', '4:3', '3:4', '4:5'];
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

    // ── SKIP_IMAGE_GENERATION shortcut (saves tokens during testing) ────────
    const skipGen = (env.SKIP_IMAGE_GENERATION || process.env.SKIP_IMAGE_GENERATION || '').toLowerCase() === 'true';
    if (skipGen) {
      console.error(`[generate-image] SKIP_IMAGE_GENERATION=true — using pre-generated image to save tokens.`);
      // Find the most recently modified .png in the temp directory
      let cachedPath = null;
      try {
        const files = fs.readdirSync(tempDir)
          .filter(f => f.endsWith('.png'))
          .map(f => ({ f, mtime: fs.statSync(path.join(tempDir, f)).mtimeMs }))
          .sort((a, b) => b.mtime - a.mtime);
        if (files.length > 0) {
          cachedPath = path.join(tempDir, files[0].f);
          console.error(`[generate-image] Reusing cached image: ${cachedPath}`);
        }
      } catch (e) {
        console.error(`[generate-image] Could not scan temp dir: ${e.message}`);
      }
      if (!cachedPath || !fs.existsSync(cachedPath)) {
        console.log(JSON.stringify({ status: "error", message: "SKIP_IMAGE_GENERATION is set but no cached images found in temp directory. Run without the flag once to generate one." }));
        process.exit(1);
      }
      console.log(JSON.stringify({
        status: "success",
        message: "Returned cached image (SKIP_IMAGE_GENERATION=true).",
        localPath: cachedPath,
        skipped: true
      }));
      process.exit(0);
    }
    // ── End SKIP shortcut ────────────────────────────────────────────────────


    // Retrieve visuals configuration (Logo URL & Image Guidelines)
    let logoUrl = '';
    let imageGuidelines = '';
    const backendUrl = env.CLAWFORCE_BACKEND_URL || process.env.CLAWFORCE_BACKEND_URL || 'https://dev-backend-clawforce.altovation.in';
    const companyId = env.COMPANY_ID || process.env.COMPANY_ID;
    const token = env.TOKEN || process.env.TOKEN;

    if (companyId) {
      try {
        console.error(`[generate-image] Fetching visuals configuration for company ${companyId}...`);
        const tokenParam = token ? `?token=${token}` : '';
        const url = `${backendUrl.replace(/\/$/, '')}/visuals/${companyId}${tokenParam}`;
        const res = await fetch(url);
        if (res.ok) {
          const configData = await res.json();
          if (configData) {
            if (configData.logoUrl) {
              logoUrl = configData.logoUrl;
              console.error(`[generate-image] Found brand logo: ${logoUrl}`);
            }
            if (configData.imageGuidelines) {
              imageGuidelines = configData.imageGuidelines;
              console.error(`[generate-image] Found brand image guidelines: ${imageGuidelines}`);
            }
          }
        } else {
          console.error(`[generate-image] Visuals endpoint returned status ${res.status}`);
        }
      } catch (err) {
        console.error(`[generate-image] Failed to fetch visuals config: ${err.message}`);
      }
    }

    // Blend prompt with visual style guidelines
    let finalPrompt = prompt;
    if (imageGuidelines && imageGuidelines.trim()) {
      console.error(`[generate-image] Merging visual style guidelines into prompt...`);
      finalPrompt = `${prompt}\n\n[Follow these visual style and brand identity guidelines: ${imageGuidelines}]`;
    }

    // Determine credentials and model endpoint
    const openaiApiKey = env.OPENAI_API_KEY || process.env.OPENAI_API_KEY;
    const geminiApiKey = env.GEMINI_API_KEY || process.env.GEMINI_API_KEY;
    const model = (params.model || env.IMAGE_GENERATOR_MODEL || '').toLowerCase();
    const provider = (params.provider || env.IMAGE_GENERATOR_PROVIDER || '').toLowerCase();

    let base64Image = '';
    let mimeType = 'image/png';

    // Force provider based on explicit parameter or fallback to model name detection
    const forceGoogle = provider === 'google' || (!provider && (model.includes('imagen') || model.includes('google')));
    const forceOpenAI = provider === 'openai' || (!provider && (model.includes('dall-e') || model.includes('openai')));

    if (openaiApiKey && openaiApiKey.trim() && forceOpenAI) {
      // Use DALL-E 3
      // Map standard ratios to DALL-E 3 dimensions
      let dallESize = '1024x1024';
      if (aspectRatio === '16:9' || aspectRatio === '4:3') {
        dallESize = '1792x1024';
      } else if (aspectRatio === '9:16' || aspectRatio === '3:4' || aspectRatio === '4:5') {
        dallESize = '1024x1792';
      }

      console.error(`[generate-image] Invoking OpenAI DALL-E 3...`);
      const response = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${openaiApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'dall-e-3',
          prompt: finalPrompt,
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
      // Use Gemini Imagen or Nano Banana Series
      let imagenModel = 'imagen-4.0-generate-001'; // Default fallback
      if (model) {
        imagenModel = model.replace(/^google\//i, '').trim();
      }

      const isGeminiModel = imagenModel.startsWith('gemini-');
      if (isGeminiModel) {
        // Use Gemini generateContent API (e.g. Nano Banana / Nano Banana Pro / Nano Banana 2)
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${imagenModel}:generateContent`;
        console.error(`[generate-image] Invoking Gemini generateContent (${imagenModel})...`);
        // Build multimodal parts array
        const parts = [
          { text: `${finalPrompt} (Aspect Ratio: ${aspectRatio})` }
        ];

        if (refImageUrl) {
          try {
            console.error(`[generate-image] Downloading reference image: ${refImageUrl}`);
            const refRes = await fetch(refImageUrl);
            if (refRes.ok) {
              const arrayBuffer = await refRes.arrayBuffer();
              const refBuffer = Buffer.from(arrayBuffer);
              
              let refMime = 'image/png';
              if (refImageUrl.toLowerCase().endsWith('.jpg') || refImageUrl.toLowerCase().endsWith('.jpeg')) {
                refMime = 'image/jpeg';
              } else if (refImageUrl.toLowerCase().endsWith('.webp')) {
                refMime = 'image/webp';
              } else if (refImageUrl.toLowerCase().endsWith('.gif')) {
                refMime = 'image/gif';
              }

              parts.push({
                inlineData: {
                  mimeType: refMime,
                  data: refBuffer.toString('base64')
                }
              });
              console.error(`[generate-image] Successfully attached reference image guide!`);
            } else {
              console.error(`[generate-image] Failed to download reference image: status ${refRes.status}`);
            }
          } catch (err) {
            console.error(`[generate-image] Failed to download reference image: ${err.message}`);
          }
        }

        const response = await fetch(`${url}?key=${geminiApiKey}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            contents: [
              {
                parts: parts
              }
            ]
          })
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Gemini generateContent API error (${response.status}): ${errorText}`);
        }

        const resJson = await response.json();
        const part = resJson.candidates?.[0]?.content?.parts?.[0];
        if (!part || !part.inlineData || !part.inlineData.data) {
          throw new Error('Malformed Gemini generateContent API response: missing inlineData image bytes.');
        }

        base64Image = part.inlineData.data;
        mimeType = part.inlineData.mimeType || 'image/png';
      } else {
        // Standard Imagen predict API
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${imagenModel}:predict`;
        console.error(`[generate-image] Invoking Google Imagen (${imagenModel})...`);
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'x-goog-api-key': geminiApiKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            instances: [
              {
                prompt: finalPrompt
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
          throw new Error(`Gemini Imagen API error (${response.status}): ${errorText}`);
        }

        const resJson = await response.json();
        if (!resJson.predictions || !resJson.predictions[0] || !resJson.predictions[0].bytesBase64Encoded) {
          throw new Error('Malformed Gemini Imagen API response: missing bytesBase64Encoded.');
        }

        base64Image = resJson.predictions[0].bytesBase64Encoded;
        mimeType = resJson.predictions[0].mimeType || 'image/png';
      }
    } else {
      console.log(JSON.stringify({ status: "error", message: "No active API key (GEMINI_API_KEY or OPENAI_API_KEY) found in context." }));
      process.exit(1);
    }

    let buffer = Buffer.from(base64Image, 'base64');

    if (logoUrl) {
      try {
        console.error(`[generate-image] Applying brand logo watermark...`);
        const { Jimp } = await import('jimp');

        const mainImage = await Jimp.read(buffer);
        const logoImage = await Jimp.read(logoUrl);

        // Calculate size for the watermark (e.g. 15% of the main image width)
        const targetWidth = Math.max(20, Math.round(mainImage.width * 0.15));
        logoImage.resize({ w: targetWidth });

        // Position at bottom-right corner with 5% padding
        const padding = Math.max(10, Math.round(mainImage.width * 0.05));
        const x = mainImage.width - logoImage.width - padding;
        const y = mainImage.height - logoImage.height - padding;

        // Apply watermark with subtle opacity
        logoImage.opacity(0.6);
        mainImage.composite(logoImage, x, y);

        // Get the new buffer
        const finalMime = mimeType === 'image/jpeg' || mimeType === 'image/jpg' ? 'image/jpeg' : 'image/png';
        buffer = await mainImage.getBuffer(finalMime);
        console.error(`[generate-image] Watermark successfully composited!`);
      } catch (err) {
        console.error(`[generate-image] Failed to apply watermark, proceeding with original generated image: ${err.message}`);
      }
    }

    // Save image to sandbox
    const ext = mimeType === 'image/jpeg' || mimeType === 'image/jpg' ? '.jpg' : '.png';
    const filename = `img_gen_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const outputFilePath = path.join(resolvedTempDir, filename);

    // Write binary buffer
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
