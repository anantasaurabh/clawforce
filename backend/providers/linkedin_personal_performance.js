import axios from 'axios';
import { getUserAuthsPath } from '../constants.js';

export async function fetchMetrics(timeRange, targetId, userId, db) {
  if (!userId) return null;

  try {
    const authPath = getUserAuthsPath(userId);
    const authRef = db.collection(authPath).doc('linkedin_personal');
    const authSnap = await authRef.get();
    const credentials = authSnap.exists ? authSnap.data().credentials : null;
    const token = credentials?.linkedin_personal_token || credentials?.access_token;

    if (!token) {
      return { error: 'Authorization Required', provider: 'linkedin_personal' };
    }

    let urn = targetId;
    if (urn === 'null' || urn === 'undefined') urn = null;

    if (!urn) {
      if (credentials.personUrn) {
        urn = credentials.personUrn;
      } else if (credentials.LINKEDIN_PERSONAL_INFO) {
        try {
          const info = JSON.parse(credentials.LINKEDIN_PERSONAL_INFO);
          if (info.length > 0) urn = info[0].urn;
        } catch (e) {}
      }
    }

    if (!urn || urn === 'null' || urn === 'undefined') return null;

    const headers = {
      Authorization: `Bearer ${token}`,
      'X-Restli-Protocol-Version': '2.0.0'
    };

    const days = timeRange === '30d' ? 30 : (timeRange === '90d' ? 90 : 7);
    const end = Date.now();
    const start = end - (days * 24 * 60 * 60 * 1000);
    
    // memberShareStatistics provides impressions, clicks, etc. for personal profile
    // Using v2 instead of rest/ to avoid 404 on OIDC sub-based URNs
    const url = `https://api.linkedin.com/v2/memberShareStatistics?q=member&member=${encodeURIComponent(urn)}&timeIntervals=(timeGranularityType:DAY,timeRange:(start:${start},end:${end}))`;
    
    console.log('[LinkedIn Personal Performance] Fetching metrics for URN:', urn);

    const res = await axios.get(url, { headers });

    const elements = res.data.elements || [];
    const chartData = elements.map(el => {
      const stats = el.totalShareStatistics;
      const date = new Date(el.timeRange.start).toISOString().split('T')[0];
      return {
        date,
        reach: stats.impressionCount || 0,
        engagement: (stats.likeCount || 0) + (stats.commentCount || 0) + (stats.shareCount || 0) + (stats.clickCount || 0)
      };
    }).slice(-days);

    const summary = chartData.reduce((acc, curr) => {
      acc.reach += curr.reach;
      acc.engagement += curr.engagement;
      return acc;
    }, { reach: 0, engagement: 0, conversion: 0 });

    return { summary, chartData };

  } catch (err) {
    console.error('Error fetching linkedin_personal metrics:', err.response?.data || err.message);
    if (err.response?.status === 401) {
        return { error: 'Authorization Required', provider: 'linkedin_personal' };
    }
    return null;
  }
}


