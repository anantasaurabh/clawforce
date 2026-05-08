import axios from 'axios';
import { getUserAuthsPath } from '../constants.js';

export async function fetchMetrics(timeRange, targetId, userId, db) {
  if (!userId) return null;

  try {
    const authPath = getUserAuthsPath(userId);
    const authRef = db.collection(authPath).doc('linkedin_social');
    const authSnap = await authRef.get();
    const credentials = authSnap.exists ? authSnap.data().credentials : null;
    const token = credentials?.linkedin_social_token || credentials?.access_token;

    if (!token) {
      return { error: 'Authorization Required', provider: 'linkedin_social' };
    }

    let urn = targetId;
    if (urn === 'null' || urn === 'undefined') urn = null;

    if (!urn && credentials.LINKEDIN_PAGE_URN) {
      try {
        const pages = JSON.parse(credentials.LINKEDIN_PAGE_URN);
        if (pages.length > 0) urn = pages[0].urn || `urn:li:organization:${pages[0].id}`;
      } catch (e) {}
    }

    if (!urn || urn === 'null' || urn === 'undefined') return null;

    const headers = {
      Authorization: `Bearer ${token}`,
      'X-Restli-Protocol-Version': '2.0.0',
      'LinkedIn-Version': '202505'
    };

    const days = timeRange === '30d' ? 30 : (timeRange === '90d' ? 90 : 7);
    const end = Date.now();
    const start = end - (days * 24 * 60 * 60 * 1000);

    const isPerson = urn.startsWith('urn:li:person:');
    
    if (isPerson) {
      console.log('[LinkedIn Social Performance] Skipping personal metrics for Social app (use Personal app instead):', urn);
      return { totalReach: 0, totalEngagement: 0, chartData: [], subAccounts: [] };
    }

    const url = `https://api.linkedin.com/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(urn)}&timeIntervals=(timeGranularityType:DAY,timeRange:(start:${start},end:${end}))`;
    
    console.log(`[LinkedIn Social Performance] Fetching metrics for Organization:`, urn);

    const res = await axios.get(url, { headers });

    const elements = res.data.elements || [];
    const chartData = elements.map(el => {
      const stats = el.totalShareStatistics;
      const d = el.timeRange.start;
      const date = d.year ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : new Date(el.timeRange.start).toISOString().split('T')[0];

      return {
        date,
        reach: stats?.impressionCount || 0,
        engagement: (stats?.likeCount || 0) + (stats?.commentCount || 0) + (stats?.shareCount || 0) + (stats?.clickCount || 0)
      };
    }).slice(-days);

    const summary = chartData.reduce((acc, curr) => {
      acc.reach += curr.reach;
      acc.engagement += curr.engagement;
      return acc;
    }, { reach: 0, engagement: 0, conversion: 0 });

    return { summary, chartData };

  } catch (err) {
    if (err.response?.data) {
      console.error('Error fetching linkedin_social metrics:', JSON.stringify(err.response.data, null, 2));
    } else {
      console.error('Error fetching linkedin_social metrics:', err.message);
    }
    
    if (err.response?.status === 401) {
        return { error: 'Authorization Required', provider: 'linkedin_social' };
    }
    return null;
  }
}



