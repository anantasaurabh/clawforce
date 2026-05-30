/**
 * Media Service — CDN Media Management
 * Handles all HTTP calls to the backend media API.
 */

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL;

/**
 * Helper to handle HTTP responses (JSON vs Plain Text errors)
 */
async function handleResponse(res, errorPrefix) {
  const contentType = res.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `${errorPrefix}: ${res.statusText}`);
    return data;
  } else {
    const text = await res.text();
    if (!res.ok) throw new Error(text || `${errorPrefix}: ${res.statusText}`);
    return text;
  }
}

/**
 * List files in a user's CDN folder
 */
export async function listFiles(userId, token, folder = '') {
  const params = new URLSearchParams({ userId, token });
  if (folder) params.append('folder', folder);

  const res = await fetch(`${BACKEND_URL}/api/media/list?${params.toString()}`);
  return handleResponse(res, 'Failed to list media');
}

/**
 * Upload a file to user's CDN folder
 */
export async function uploadFile(userId, token, file, folder = '') {
  const formData = new FormData();
  formData.append('file', file);
  if (folder) formData.append('folder', folder);

  const params = new URLSearchParams({ userId, token });
  const res = await fetch(`${BACKEND_URL}/api/media/upload?${params.toString()}`, {
    method: 'POST',
    body: formData
  });

  return handleResponse(res, 'Upload failed');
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

  return handleResponse(res, 'Delete failed');
}

/**
 * Get storage usage stats
 */
export async function getUsage(userId, token) {
  const params = new URLSearchParams({ userId, token });
  const res = await fetch(`${BACKEND_URL}/api/media/usage?${params.toString()}`);
  return handleResponse(res, 'Failed to get usage');
}

/**
 * Create an image generation task for the image-creator agent
 */
export async function createImageTask(taskService, userId, prompt, aspectRatio = '1:1', refImageUrl = '') {
  const metadata = {
    prompt,
    aspectRatio,
    source: 'media-library',
    saveToLibrary: true
  };
  if (refImageUrl) {
    metadata.refImageUrl = refImageUrl;
  }
  return taskService.createOperation(userId, 'image-creator', `Generate Image: ${prompt.substring(0, 60)}...`, prompt, metadata);
}
