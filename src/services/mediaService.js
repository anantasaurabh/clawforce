/**
 * Media Service — CDN Media Management
 * Handles all HTTP calls to the backend media API.
 */

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL;

/**
 * List files in a user's CDN folder
 */
export async function listFiles(userId, token, folder = '') {
  const params = new URLSearchParams({ userId, token });
  if (folder) params.append('folder', folder);

  const res = await fetch(`${BACKEND_URL}/api/media/list?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to list media: ${res.statusText}`);
  return res.json();
}

/**
 * Upload a file to user's CDN folder
 */
export async function uploadFile(userId, token, file, folder = '') {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('userId', userId);
  formData.append('token', token);
  if (folder) formData.append('folder', folder);

  const res = await fetch(`${BACKEND_URL}/api/media/upload`, {
    method: 'POST',
    body: formData
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Upload failed: ${res.statusText}`);
  return data;
}

/**
 * Delete a file from user's CDN folder
 */
export async function deleteFile(userId, token, filepath) {
  const res = await fetch(`${BACKEND_URL}/api/media/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, token, filepath })
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Delete failed: ${res.statusText}`);
  return data;
}

/**
 * Get storage usage stats
 */
export async function getUsage(userId, token) {
  const params = new URLSearchParams({ userId, token });
  const res = await fetch(`${BACKEND_URL}/api/media/usage?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to get usage: ${res.statusText}`);
  return res.json();
}

/**
 * Create an image generation task for the image-creator agent
 */
export async function createImageTask(taskService, userId, prompt, aspectRatio = '1:1') {
  return taskService.createOperation(userId, 'image-creator', `Generate Image: ${prompt.substring(0, 60)}...`, prompt, {
    prompt,
    aspectRatio,
    source: 'media-library',
    saveToLibrary: true
  });
}
