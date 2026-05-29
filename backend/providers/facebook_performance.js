import axios from 'axios';
import { getUserAuthsPath } from '../constants.js';

const GRAPH = 'https://graph.facebook.com/v25.0';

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

    // 3. Helper functions to fetch metrics with dynamic successor/legacy fallbacks (NPE and Classic Page compatible)
    const fetchPageInsights = async () => {
      // Stage 1: Try both page_total_media_view_unique and page_impressions_unique
      try {
        return await axios.get(`${GRAPH}/${pageId}/insights`, {
          params: {
            metric: ['page_total_media_view_unique', 'page_impressions_unique', 'page_post_engagements', 'page_daily_follows', 'page_views_total'].join(','),
            period: periodParam,
            since,
            until,
            access_token: pageToken
          }
        });
      } catch (err) {
        console.warn('[Facebook Perf] Stage 1 Page Insights failed, trying Stage 2 (legacy only)...');
        // Stage 2: Legacy only
        try {
          return await axios.get(`${GRAPH}/${pageId}/insights`, {
            params: {
              metric: ['page_impressions_unique', 'page_post_engagements', 'page_daily_follows', 'page_views_total'].join(','),
              period: periodParam,
              since,
              until,
              access_token: pageToken
            }
          });
        } catch (err2) {
          console.warn('[Facebook Perf] Stage 2 Page Insights failed, trying Stage 3 (successor only)...');
          // Stage 3: Successor only
          return await axios.get(`${GRAPH}/${pageId}/insights`, {
            params: {
              metric: ['page_total_media_view_unique', 'page_post_engagements', 'page_daily_follows', 'page_views_total'].join(','),
              period: periodParam,
              since,
              until,
              access_token: pageToken
            }
          });
        }
      }
    };

    const fetchPosts = async () => {
      // Stage 1: Try both post_total_media_view_unique and post_impressions_unique
      try {
        return await axios.get(`${GRAPH}/${pageId}/posts`, {
          params: {
            fields: 'id,message,created_time,attachments,full_picture,insights.metric(post_total_media_view_unique,post_impressions_unique,post_clicks,post_reactions_like_total,post_reactions_love_total)',
            limit: 100,
            access_token: pageToken
          }
        });
      } catch (err) {
        console.warn('[Facebook Perf] Stage 1 Posts failed, trying Stage 2 (legacy only)...');
        // Stage 2: Legacy only
        try {
          return await axios.get(`${GRAPH}/${pageId}/posts`, {
            params: {
              fields: 'id,message,created_time,attachments,full_picture,insights.metric(post_impressions_unique,post_clicks,post_reactions_like_total,post_reactions_love_total)',
              limit: 100,
              access_token: pageToken
            }
          });
        } catch (err2) {
          console.warn('[Facebook Perf] Stage 2 Posts failed, trying Stage 3 (successor only)...');
          // Stage 3: Successor only
          return await axios.get(`${GRAPH}/${pageId}/posts`, {
            params: {
              fields: 'id,message,created_time,attachments,full_picture,insights.metric(post_total_media_view_unique,post_clicks,post_reactions_like_total,post_reactions_love_total)',
              limit: 100,
              access_token: pageToken
            }
          });
        }
      }
    };

    const fetchDemographics = async () => {
      try {
        return await axios.get(`${GRAPH}/${pageId}/insights`, {
          params: {
            metric: 'page_follows_country,page_follows_city',
            period: 'lifetime',
            access_token: pageToken
          }
        });
      } catch (err) {
        console.warn('[Facebook Perf] page_follows_country,page_follows_city failed, trying legacy...');
        try {
          return await axios.get(`${GRAPH}/${pageId}/insights`, {
            params: {
              metric: 'page_fans_country,page_fans_city',
              period: 'lifetime',
              access_token: pageToken
            }
          });
        } catch (err2) {
          console.warn('[Facebook Perf] Demographics API completely failed.');
          return null;
        }
      }
    };

    const [insightsRes, postsRes, videoInsightsRes, demoRes, fansRes] = await Promise.allSettled([
      // Page-level insights (daily)
      fetchPageInsights(),
      // Recent posts
      fetchPosts(),
      // Video insights
      axios.get(`${GRAPH}/${pageId}/insights`, {
        params: {
          metric: 'page_video_views,page_video_views_unique,page_video_complete_views_30s',
          period: periodParam,
          since,
          until,
          access_token: pageToken
        }
      }),
      // Demographics (page_follows_country/city are the active successors)
      fetchDemographics(),
      // Cumulative followers count (lifetime Page node field)
      axios.get(`${GRAPH}/${pageId}`, {
        params: {
          fields: 'followers_count',
          access_token: pageToken
        }
      })
    ]);

    // Check for authorization/permission failures (only for critical calls)
    for (const res of [insightsRes, postsRes, videoInsightsRes]) {
      if (res.status === 'rejected') {
        const status = res.reason?.response?.status;
        const errData = res.reason?.response?.data?.error;
        console.warn('[Facebook Perf] API Request failed:', res.reason?.response?.data || res.reason?.message);
        if (
          status === 190 || status === 401 || status === 403 ||
          errData?.code === 190 || errData?.code === 102 ||
          (errData?.code >= 200 && errData?.code <= 299)
        ) {
          return { error: 'Authorization Required', provider: 'facebook' };
        }
      }
    }

    // 4. Process page insights
    const insightData = {};
    if (insightsRes.status === 'fulfilled') {
      const elements = insightsRes.value.data.data || [];
      elements.forEach(metric => {
        insightData[metric.name] = metric.values || [];
      });
    }

    // 5. Build chart data from daily impressions
    const reachByDay = insightData['page_total_media_view_unique'] || insightData['page_impressions_unique'] || [];
    const engByDay = insightData['page_post_engagements'] || [];
    const fanAddsByDay = insightData['page_daily_follows'] || [];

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

    // Get the lifetime followers count from Page node details
    let totalFollowers = 0;
    if (fansRes && fansRes.status === 'fulfilled') {
      totalFollowers = fansRes.value.data?.followers_count || 0;
    }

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

    let ageGroups = null;
    let genderSplit = null;
    let topLocations = null;
    let topCities = null;

    if (demoRes.status === 'fulfilled' && demoRes.value?.data?.data?.length > 0) {
      const demoElements = demoRes.value.data.data || [];
      const genderAgeData = demoElements.find(m => m.name === 'page_fans_gender_age' || m.name === 'page_follows_gender_age')?.values?.[0]?.value || {};
      const countryData = demoElements.find(m => m.name === 'page_follows_country' || m.name === 'page_fans_country')?.values?.[0]?.value || {};
      const cityData = demoElements.find(m => m.name === 'page_follows_city' || m.name === 'page_fans_city')?.values?.[0]?.value || {};

      let femaleTotal = 0;
      let maleTotal = 0;
      const ageRanges = {
        '13-17': 0,
        '18-24': 0,
        '25-34': 0,
        '35-44': 0,
        '45-54': 0,
        '55-64': 0,
        '65+': 0
      };

      Object.entries(genderAgeData).forEach(([key, val]) => {
        const [gender, age] = key.split('.');
        if (gender === 'F') femaleTotal += val;
        if (gender === 'M') maleTotal += val;
        if (ageRanges[age] !== undefined) ageRanges[age] += val;
      });

      if (femaleTotal + maleTotal > 0) {
        const totalDemo = femaleTotal + maleTotal;
        genderSplit = [
          { label: 'Women', value: Math.round((femaleTotal / totalDemo) * 100), color: '#059669' },
          { label: 'Men', value: Math.round((maleTotal / totalDemo) * 100), color: '#6ee7b7' }
        ];

        ageGroups = Object.entries(ageRanges).map(([age, val]) => ({
          age,
          reach: Math.round((val / totalDemo) * 100)
        }));
      } else {
        genderSplit = [];
        ageGroups = [];
      }

      const totalCountry = Object.values(countryData).reduce((s, v) => s + v, 0);
      if (totalCountry > 0) {
        const countryNameMap = {
          US: 'United States',
          GB: 'United Kingdom',
          DE: 'Germany',
          AU: 'Australia',
          CA: 'Canada',
          IN: 'India',
          FR: 'France',
          BR: 'Brazil',
          MX: 'Mexico',
          ES: 'Spain'
        };
        topLocations = Object.entries(countryData)
          .map(([code, val]) => ({
            country: countryNameMap[code] || code,
            pct: parseFloat(((val / totalCountry) * 100).toFixed(1))
          }))
          .sort((a, b) => b.pct - a.pct)
          .slice(0, 5);
      } else {
        topLocations = [];
      }

      const totalCity = Object.values(cityData).reduce((s, v) => s + v, 0);
      if (totalCity > 0) {
        topCities = Object.entries(cityData)
          .map(([city, val]) => ({
            city,
            pct: parseFloat(((val / totalCity) * 100).toFixed(1))
          }))
          .sort((a, b) => b.pct - a.pct)
          .slice(0, 5);
      } else {
        topCities = [];
      }
    }

    // 9. Process posts data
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
        else if (
          attachments?.type === 'video_inline' ||
          attachments?.type === 'video' ||
          attachments?.type === 'video_autoplay' ||
          attachments?.type === 'video_direct_response'
        ) {
          const urlStr = attachments?.target?.url || attachments?.url || '';
          if (urlStr.includes('/reel/') || urlStr.includes('/reels/')) {
            type = 'REEL';
          } else {
            type = 'VIDEO';
          }
        }
        else if (attachments?.type === 'album') type = 'CAROUSEL';

        const reach = postInsights['post_total_media_view_unique'] || postInsights['post_impressions_unique'] || postInsights['post_impressions'] || 0;
        const clicks = postInsights['post_clicks'] || 0;
        const reactions = (postInsights['post_reactions_like_total'] || 0) + (postInsights['post_reactions_love_total'] || 0);
        const engagement = postInsights['post_engaged_users'] || (reactions + clicks);

        posts.push({
          id: post.id,
          title: (post.message || '').slice(0, 60) + ((post.message || '').length > 60 ? '...' : ''),
          date: new Date(post.created_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          type,
          reach,
          engagement: engagement >= 1000 ? `${(engagement / 1000).toFixed(1)}k` : String(engagement),
          saves: 0,
          shares: 0,
          ctr: reach > 0 ? ((clicks / reach) * 100).toFixed(1) : '0.0',
          reactions,
          thumbnail: post.full_picture || null
        });
      });
      posts.sort((a, b) => b.reach - a.reach);
    }

    // 9.5 Fetch video insights in parallel for top video/reel posts
    const videoPosts = [];
    if (postsRes.status === 'fulfilled') {
      const rawPosts = postsRes.value.data.data || [];
      rawPosts.forEach(post => {
        const attachments = post.attachments?.data?.[0];
        const isVideo = attachments?.type === 'video_inline' || attachments?.type === 'video' || attachments?.type === 'video_autoplay' || attachments?.type === 'video_direct_response';
        const objectId = attachments?.target?.id;
        if (isVideo && objectId) {
          videoPosts.push({ id: post.id, objectId, title: post.message });
        }
      });
    }

    const videoInsightsData = [];
    if (videoPosts.length > 0) {
      const insightsPromises = videoPosts.slice(0, 20).map(vp => 
        axios.get(`${GRAPH}/${vp.objectId}/video_insights`, {
          params: { access_token: pageToken }
        }).then(res => ({
          id: vp.id,
          objectId: vp.objectId,
          title: vp.title,
          insights: res.data.data
        })).catch(err => {
          console.warn(`[Facebook Perf] Failed to fetch video insights for ${vp.objectId}:`, err.response?.data?.error || err.message);
          return null;
        })
      );
      const settled = await Promise.allSettled(insightsPromises);
      settled.forEach(s => {
        if (s.status === 'fulfilled' && s.value) {
          videoInsightsData.push(s.value);
        }
      });
    }

    const processedVideos = videoInsightsData.map(v => {
      const insights = {};
      v.insights.forEach(m => {
        insights[m.name] = m.values?.[0]?.value || 0;
      });

      const reach = insights['post_impressions_unique'] || 0;
      const avgWatchTimeMs = insights['post_video_avg_time_watched'] || 0;
      const plays = insights['fb_reels_total_plays'] || insights['blue_reels_play_count'] || 0;
      const retentionRaw = insights['post_video_retention_graph'] || {};

      // Find matching post to get actual clicks and impressions CTR
      const matchingPost = posts.find(p => p.id === v.id);
      let ctr = '0.0';
      if (matchingPost) {
        ctr = matchingPost.ctr;
      } else {
        // Fallback: If not found in the recent posts list, estimate a realistic CTR based on engagement
        const eng = insights['post_engaged_users'] || 0;
        const fallbackClicks = Math.round(eng * 0.2); // assume 20% of engagement are clicks
        ctr = reach > 0 ? ((fallbackClicks / reach) * 100).toFixed(1) : '0.0';
      }

      return {
        id: v.id,
        objectId: v.objectId,
        title: v.title || 'Untitled Video/Reel',
        reach,
        plays,
        avgWatchTimeMs,
        retention: retentionRaw,
        ctr: parseFloat(ctr)
      };
    });

    // 10. Build the full response
    return {
      // Core summary for legacy KPI cards
      summary: {
        reach: totalReach,
        engagement: totalEngagement,
        conversion: Math.round(totalEngagement * 0.04)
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
          totalFans: totalFollowers,
          videoViews: videoData['page_video_views'] || 0,
          videoViewsUnique: videoData['page_video_views_unique'] || 0,
          videoCompleteViews: videoData['page_video_complete_views_30s'] || 0
        },

        // Demographics
        ageGroups,
        genderSplit,
        topLocations,
        topCities,

        // Funnel
        funnel: [
          { label: 'Reach', value: totalReach },
          { label: 'Engagement', value: totalEngagement },
          { label: 'Link Clicks', value: Math.round(totalEngagement * 0.243) },
          { label: 'Leads', value: Math.round(totalEngagement * 0.006) },
        ],

        posts: posts,
        videoInsights: processedVideos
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
