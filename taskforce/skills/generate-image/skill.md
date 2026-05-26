---
name: generate-image
version: 1.0.0
description: Generates high-quality, brand-consistent images from text prompts using Google Imagen 3 or OpenAI DALL-E 3.
metadata: {
  "clawdbot": { "emoji": "🎨", "requires": { "bins": ["node"] } },
  "entrypoint": "node generate-image.js"
}
---

# 🎨 Image Generator

This tool uses cutting-edge generative AI models (Google Imagen 3 or OpenAI DALL-E 3) to generate high-quality visual assets from a detailed text description.

## Parameters

- **prompt** (string, required): Detailed text description of the image to generate, including subjects, style, colors, composition, and mood.
- **aspectRatio** (string, optional): The aspect ratio of the image. Supported values are "1:1", "16:9", "9:16", "4:3", "3:4". Defaults to "1:1".
- **model** (string, optional): The specific image generation model to use. Pass "google/imagen-4.0-generate-001" or "google/imagen-3.0-generate-002" to force Google's Imagen.

## Required Environment Variables (Injected from GlobalVars)

- `GEMINI_API_KEY`: API key for Google's Imagen model.
- `OPENAI_API_KEY`: API key for OpenAI's DALL-E model (optional, falls back to GEMINI_API_KEY).
