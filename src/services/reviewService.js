import { configService } from './firestore';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://dev-backend-clawforce.altovation.in';

class ReviewService {
  constructor() {
    this.token = null;
    this.userId = null;
  }

  async init(userId) {
    this.userId = userId;
    this.token = await configService.initializeGlobalReviewToken(userId);
  }

  async getStats() {
    if (!this.token || !this.userId) throw new Error('ReviewService not initialized');
    const response = await fetch(`${BACKEND_URL}/api/review/stats?userId=${this.userId}&token=${this.token}`);
    if (!response.ok) throw new Error('Failed to fetch stats');
    return response.json();
  }

  async getPosts(agentId, status = 'all') {
    if (!this.token || !this.userId) throw new Error('ReviewService not initialized');
    let url = `${BACKEND_URL}/api/${agentId}/posts?userId=${this.userId}&token=${this.token}&status=${status}`;
    
    const response = await fetch(url);
    if (!response.ok) throw new Error('Failed to fetch posts');
    return response.json();
  }

  async approvePost(agentId, postId, action = 'approve') {
    if (!this.token || !this.userId) throw new Error('ReviewService not initialized');
    const response = await fetch(`${BACKEND_URL}/api/${agentId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: this.userId,
        token: this.token,
        postId,
        action
      })
    });
    if (!response.ok) throw new Error('Failed to approve post');
    return response.json();
  }

  async updatePost(agentId, postId, data) {
    if (!this.token || !this.userId) throw new Error('ReviewService not initialized');
    const response = await fetch(`${BACKEND_URL}/api/${agentId}/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: this.userId,
        token: this.token,
        postId,
        ...data
      })
    });
    if (!response.ok) throw new Error('Failed to update post');
    return response.json();
  }

  async deletePost(agentId, postId) {
    if (!this.token || !this.userId) throw new Error('ReviewService not initialized');
    const response = await fetch(`${BACKEND_URL}/api/${agentId}/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: this.userId,
        token: this.token,
        postId
      })
    });
    if (!response.ok) throw new Error('Failed to delete post');
    return response.json();
  }

  async batchDelete(agentId, postIds) {
    if (!this.token || !this.userId) throw new Error('ReviewService not initialized');
    const response = await fetch(`${BACKEND_URL}/api/${agentId}/batch-delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: this.userId,
        token: this.token,
        postIds
      })
    });
    if (!response.ok) throw new Error('Failed to batch delete posts');
    return response.json();
  }

  async createPost(agentId, data) {
    if (!this.token || !this.userId) throw new Error('ReviewService not initialized');
    const response = await fetch(`${BACKEND_URL}/api/${agentId}/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: this.userId,
        token: this.token,
        ...data
      })
    });
    if (!response.ok) throw new Error('Failed to create post');
    return response.json();
  }
}

export const reviewService = new ReviewService();
