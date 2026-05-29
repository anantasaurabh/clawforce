import axios from 'axios';
import { getUserAuthsPath } from '../constants.js';

const GRAPH = 'https://graph.facebook.com/v19.0';

/**
 * Convert a timeRange string to Facebook's since/until Unix timestamps
 */
function getDateRange(timeRange, startDate, endDate) {
  const now = Math.floor(Date.now() / 1000);
  let since, until;

  if (timeRange === 'custom' && startDate && endDate) {
    since = Math.floor(new Date(startDate).getTime() / 1000);
    until = Math.floor(new Date(endDate).getTime() / 1000);
  } else {
    const days = timeRange === '90d' ? 90 : timeRange === '30d' ? 30 : 7;
    since = now - days * 86400;
    until = now;
  }
  return { since, until };
}

/**
 * Fetch Facebook Page Insights via Graph API
 * Credentials stored:
 *   credentials.FACEBOOK_PAGE_LIST  → JSON array of { id, name, token, pic, category }
 *   credentials.facebook_access_token → user-level token (fallback)
 */
export async function fetchMetrics(timeRange, targetId, userId, db, startDate, endDate) {
  if (!userId) return null;

  try {
    // 1. Load credentials from Firestore
    const authPath = getUserAuthsPath(userId);
    const authRef = db.collection(authPath).doc('facebook');
    const authSnap = await authRef.get();
    const credentials = authSnap.exists ? authSnap.data().credentials : null;

    if (!credentials || !credentials.facebook_access_token) {
      return { error: 'Authorization Required', provider: 'facebook' };
    }

    // 2. Pick the page to analyze
    let pages = [];
    if (credentials.FACEBOOK_PAGE_LIST) {
      try { pages = JSON.parse(credentials.FACEBOOK_PAGE_LIST); } catch (e) {}
    }

    let page = null;
    if (targetId && targetId !== 'null' && targetId !== 'undefined') {
      page = pages.find(p => p.id === targetId);
    }
    if (!page && pages.length > 0) page = pages[0];
    if (!page) {
      return { error: 'No Facebook Page found. Please configure your page in Settings.', provider: 'facebook' };
    }

    const pageToken = page.token || credentials.facebook_access_token;
    const pageId = page.id;
    const { since, until } = getDateRange(timeRange, startDate, endDate);
    const periodParam = 'day';

    // 3. Fetch multiple insight metrics in parallel
    const insightMetrics = [
      'page_impressions',           // total reach
      'page_impressions_unique',    // unique reach
      'page_engaged_users',         // engaged users
      'page_post_engagements',      // total engagement actions
      'page_fan_adds',              // new fans
      'page_fans',                  // total fans (single value)
      'page_views_total',           // page views
    ];

    const [insightsRes, postsRes, videoInsightsRes] = await Promise.allSettled([
      // Page-level insights (daily)
      axios.get(`${GRAPH}/${pageId}/insights`, {
        params: {
          metric: insightMetrics.join(','),
          period: periodParam,
          since,
          until,
          access_token: pageToken
        }
      }),
      // Recent posts
      axios.get(`${GRAPH}/${pageId}/posts`, {
        params: {
          fields: 'id,message,created_time,attachments,full_picture,insights.metric(post_impressions,post_impressions_unique,post_engaged_users,post_clicks,post_reactions_like_total,post_reactions_love_total)',
          limit: 10,
          since,
          access_token: pageToken
        }
      }),
      // Video insights
      axios.get(`${GRAPH}/${pageId}/insights`, {
        params: {
          metric: 'page_video_views,page_video_views_unique,page_video_complete_views_30s',
          period: periodParam,
          since,
          until,
          access_token: pageToken
        }
      })
    ]);

    // 4. Process page insights
    const insightData = {};
    if (insightsRes.status === 'fulfilled') {
      const elements = insightsRes.value.data.data || [];
      elements.forEach(metric => {
        insightData[metric.name] = metric.values || [];
      });
    } else {
      console.error('[Facebook Perf] Insights fetch failed:', insightsRes.reason?.response?.data || insightsRes.reason?.message);
      // If auth fails, return the auth error
      if (insightsRes.reason?.response?.status === 190 || insightsRes.reason?.response?.status === 401) {
        return { error: 'Authorization Required', provider: 'facebook' };
      }
    }

    // 5. Build chart data from daily impressions
    const reachByDay = insightData['page_impressions_unique'] || insightData['page_impressions'] || [];
    const engByDay = insightData['page_post_engagements'] || insightData['page_engaged_users'] || [];
    const fanAddsByDay = insightData['page_fan_adds'] || [];

    const chartData = reachByDay.map((pt, i) => ({
      date: pt.end_time ? pt.end_time.split('T')[0] : `Day ${i + 1}`,
      reach: pt.value || 0,
      engagement: (engByDay[i]?.value) || 0,
      newFans: (fanAddsByDay[i]?.value) || 0
    })).filter(d => d.reach > 0 || d.engagement > 0);

    // 6. Aggregate summary totals
    const totalReach = chartData.reduce((s, d) => s + d.reach, 0);
    const totalEngagement = chartData.reduce((s, d) => s + d.engagement, 0);
    const totalFanAdds = chartData.reduce((s, d) => s + (d.newFans || 0), 0);

    // Get the most recent page_fans value (cumulative)
    const fansData = insightData['page_fans'];
    const totalFans = fansData?.length > 0 ? (fansData[fansData.length - 1]?.value || 0) : 0;

    const engagementRate = totalReach > 0 ? ((totalEngagement / totalReach) * 100).toFixed(2) : '0.00';

    // 7. Process video insights
    const videoData = {};
    if (videoInsightsRes.status === 'fulfilled') {
      const videoElements = videoInsightsRes.value.data.data || [];
      videoElements.forEach(m => {
        const total = (m.values || []).reduce((s, v) => s + (v.value || 0), 0);
        videoData[m.name] = total;
      });
    }

    // 8. Process posts data
    const posts = [];
    if (postsRes.status === 'fulfilled') {
      const rawPosts = postsRes.value.data.data || [];
      rawPosts.forEach(post => {
        const postInsights = {};
        (post.insights?.data || []).forEach(m => {
          postInsights[m.name] = m.values?.[0]?.value || 0;
        });

        const attachments = post.attachments?.data?.[0];
        let type = 'TEXT';
        if (attachments?.type === 'share') type = 'LINK';
        else if (attachments?.type === 'photo') type = 'IMAGE';
        else if (attachments?.type === 'video_inline') type = 'VIDEO';
        else if (attachments?.type === 'album') type = 'CAROUSEL';

        const reach = postInsights['post_impressions_unique'] || postInsights['post_impressions'] || 0;
        const clicks = postInsights['post_clicks'] || 0;
        const reactions = (postInsights['post_reactions_like_total'] || 0) + (postInsights['post_reactions_love_total'] || 0);
        const engagement = postInsights['post_engaged_users'] || 0;

        posts.push({
          id: post.id,
          title: (post.message || '').slice(0, 60) + ((post.message || '').length > 60 ? '...' : ''),
          date: new Date(post.created_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          type,
          reach,
          engagement: engagement >= 1000 ? `${(engagement / 1000).toFixed(1)}k` : String(engagement),
          saves: 0, // FB Graph doesn't expose saves
          shares: 0,
          ctr: reach > 0 ? ((clicks / reach) * 100).toFixed(1) : '0.0',
          reactions,
          thumbnail: post.full_picture || null
        });
      });
    }

    // 9. Build the full response
    return {
      // Core summary for legacy KPI cards
      summary: {
        reach: totalReach,
        engagement: totalEngagement,
        conversion: Math.round(totalEngagement * 0.04) // estimated link clicks ~4% of eng
      },
      chartData,

      // Extended Facebook-specific fields
      facebook: {
        pageName: page.name,
        pageId: page.id,
        pagePic: page.pic,

        kpi: {
          totalReach,
          totalEngagement,
          engagementRate: parseFloat(engagementRate),
          followerGrowth: totalFanAdds,
          totalFans,
          videoViews: videoData['page_video_views'] || 0,
          videoViewsUnique: videoData['page_video_views_unique'] || 0,
          videoCompleteViews: videoData['page_video_complete_views_30s'] || 0
        },

        // Funnel: estimated from reach→engagement→clicks→leads
        funnel: [
          { label: 'Reach', value: totalReach },
          { label: 'Engagement', value: totalEngagement },
          { label: 'Link Clicks', value: Math.round(totalEngagement * 0.243) },
          { label: 'Leads', value: Math.round(totalEngagement * 0.006) },
        ],

        posts: posts.slice(0, 8)
      }
    };

  } catch (err) {
    console.error('[Facebook Performance] Error:', err.response?.data || err.message);
    if (err.response?.status === 190 || err.response?.status === 401) {
      return { error: 'Authorization Required', provider: 'facebook' };
    }
    return null;
  }
}
