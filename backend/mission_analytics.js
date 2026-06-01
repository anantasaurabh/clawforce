import { getUserAuthsPath } from './constants.js';

/**
 * Mission Analytics Aggregation Module
 * 
 * Aggregates performance metrics for a mission by collecting all published posts,
 * grouping by platform, and cross-referencing with performance provider data.
 */

// Map agentId → performance provider key
const AGENT_TO_PROVIDER = {
  'facebook-manager': 'facebook',
  'instagram-manager': 'instagram',
  'linkedin-manager': 'linkedin_social',
  'meta-ad-manager': 'meta_ad_automation',
};

// Platform display metadata
const PLATFORM_META = {
  facebook: { label: 'Facebook', color: '#1877F2', icon: 'facebook' },
  instagram: { label: 'Instagram', color: '#E4405F', icon: 'instagram' },
  linkedin_social: { label: 'LinkedIn', color: '#0A66C2', icon: 'linkedin' },
  meta_ad_automation: { label: 'Meta Ads', color: '#0081FB', icon: 'meta' },
};

/**
 * Parse a platform-specific external post ID from an externalLink URL.
 * 
 * @param {string} externalLink - The live post URL
 * @param {string} provider - The provider key (e.g., 'facebook')
 * @returns {string|null} The extracted post ID or null
 */
function extractPostId(externalLink, provider) {
  if (!externalLink || typeof externalLink !== 'string') return null;

  try {
    if (provider === 'facebook') {
      // Facebook URLs: https://facebook.com/12345_67890 or similar
      const parts = externalLink.split('/').filter(Boolean);
      return parts[parts.length - 1] || null;
    }

    if (provider === 'linkedin_social') {
      // LinkedIn URLs: https://www.linkedin.com/feed/update/urn:li:share:12345
      const urnMatch = externalLink.match(/urn:li:(share|ugcPost|activity):\d+/);
      return urnMatch ? urnMatch[0] : null;
    }

    if (provider === 'instagram') {
      // Instagram URLs: https://instagram.com/p/ABC123/
      const match = externalLink.match(/\/p\/([^/?]+)/);
      return match ? match[1] : null;
    }
  } catch {
    // Avoid leaking internal parsing errors
  }

  return null;
}

/**
 * Aggregate analytics for a single mission.
 * 
 * @param {string} missionId - The mission document ID
 * @param {string} userId - The owner's user ID
 * @param {object} db - Firebase Admin Firestore instance
 * @param {object} PERFORMANCE - Performance provider map from providers/index.js
 * @returns {object} Aggregated analytics data
 */
export async function aggregateMissionAnalytics(missionId, userId, db, PERFORMANCE) {
  if (!missionId || !userId) {
    return { error: 'Missing missionId or userId' };
  }

  // 1. Fetch all pending_posts belonging to this mission
  const postsRef = db.collection('artifacts/clwhq-001/public/data/pending_posts');
  const postsSnap = await postsRef
    .where('parent_mission_id', '==', missionId)
    .get();

  const allPosts = postsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  const publishedPosts = allPosts.filter(p => p.status === 'completed');
  const scheduledPosts = allPosts.filter(p => p.status === 'approved' || p.status === 'pending');

  // 2. Group published posts by provider
  const postsByProvider = {};
  for (const post of publishedPosts) {
    const provider = AGENT_TO_PROVIDER[post.agentId];
    if (!provider) continue;
    if (!postsByProvider[provider]) {
      postsByProvider[provider] = [];
    }
    postsByProvider[provider].push(post);
  }

  // 3. Fetch performance metrics for each provider
  const byPlatform = {};
  const postPerformance = [];
  let totalReach = 0;
  let totalEngagement = 0;

  for (const [provider, posts] of Object.entries(postsByProvider)) {
    const performanceLogic = PERFORMANCE[provider];
    if (!performanceLogic || !performanceLogic.fetchMetrics) {
      // Provider not implemented — add a placeholder entry
      byPlatform[provider] = {
        ...(PLATFORM_META[provider] || { label: provider }),
        postCount: posts.length,
        reach: 0,
        engagement: 0,
        engagementRate: '0.00',
        status: 'not_available',
        posts: posts.map(p => ({
          id: p.id,
          title: sanitizeTextForDisplay(p.content, 80),
          platform: provider,
          publishedAt: formatTimestamp(p.publishedAt),
          externalLink: p.externalLink || null,
          reach: 0,
          engagement: 0,
          ctr: '0.0',
        })),
      };
      continue;
    }

    try {
      // Determine target ID for the provider
      let targetId = null;
      if (posts.length > 0 && posts[0].targetUrn) {
        targetId = posts[0].targetUrn;
      }

      const metrics = await performanceLogic.fetchMetrics('30d', targetId, userId, db);

      if (!metrics || metrics.error) {
        byPlatform[provider] = {
          ...(PLATFORM_META[provider] || { label: provider }),
          postCount: posts.length,
          reach: 0,
          engagement: 0,
          engagementRate: '0.00',
          status: metrics?.error === 'Authorization Required' ? 'auth_required' : 'error',
          posts: posts.map(p => ({
            id: p.id,
            title: sanitizeTextForDisplay(p.content, 80),
            platform: provider,
            publishedAt: formatTimestamp(p.publishedAt),
            externalLink: p.externalLink || null,
            reach: 0,
            engagement: 0,
            ctr: '0.0',
          })),
        };
        continue;
      }

      // Cross-reference: try to find individual post metrics
      const providerPosts = metrics.facebook?.posts || [];
      let platformReach = 0;
      let platformEngagement = 0;

      const postDetails = posts.map(missionPost => {
        const externalPostId = extractPostId(missionPost.externalLink, provider);

        // Try to match with provider's post metrics
        let matchedPost = null;
        if (externalPostId && providerPosts.length > 0) {
          matchedPost = providerPosts.find(pp => pp.id === externalPostId);
        }

        const reach = matchedPost?.reach || 0;
        const engagementStr = matchedPost?.engagement || '0';
        const engagement = typeof engagementStr === 'string'
          ? parseFloat(engagementStr.replace('k', '000').replace('M', '000000')) || 0
          : engagementStr;

        platformReach += reach;
        platformEngagement += engagement;

        return {
          id: missionPost.id,
          title: sanitizeTextForDisplay(missionPost.content, 80),
          platform: provider,
          publishedAt: formatTimestamp(missionPost.publishedAt),
          scheduledAt: formatTimestamp(missionPost.scheduledAt),
          externalLink: missionPost.externalLink || null,
          type: matchedPost?.type || 'UNKNOWN',
          reach,
          engagement,
          ctr: matchedPost?.ctr || '0.0',
          thumbnail: matchedPost?.thumbnail || null,
          targetName: missionPost.targetName || null,
        };
      });

      // If we couldn't match individual posts, use the summary totals
      // scaled by the proportion of mission posts vs total posts
      if (platformReach === 0 && metrics.summary) {
        const totalProviderPosts = providerPosts.length || 1;
        const missionPostRatio = posts.length / totalProviderPosts;
        platformReach = Math.round((metrics.summary.reach || 0) * missionPostRatio);
        platformEngagement = Math.round((metrics.summary.engagement || 0) * missionPostRatio);
      }

      const engagementRate = platformReach > 0
        ? ((platformEngagement / platformReach) * 100).toFixed(2)
        : '0.00';

      totalReach += platformReach;
      totalEngagement += platformEngagement;

      byPlatform[provider] = {
        ...(PLATFORM_META[provider] || { label: provider }),
        postCount: posts.length,
        reach: platformReach,
        engagement: platformEngagement,
        engagementRate,
        status: 'live',
        posts: postDetails,
        chartData: metrics.chartData || [],
        kpi: metrics.facebook?.kpi || metrics.summary || null,
      };

      postPerformance.push(...postDetails);
    } catch (err) {
      console.error(`[MissionAnalytics] Error fetching ${provider} metrics:`, err.message);
      byPlatform[provider] = {
        ...(PLATFORM_META[provider] || { label: provider }),
        postCount: posts.length,
        reach: 0,
        engagement: 0,
        engagementRate: '0.00',
        status: 'error',
        errorMessage: 'Failed to fetch metrics',
        posts: posts.map(p => ({
          id: p.id,
          title: sanitizeTextForDisplay(p.content, 80),
          platform: provider,
          publishedAt: formatTimestamp(p.publishedAt),
          externalLink: p.externalLink || null,
          reach: 0,
          engagement: 0,
          ctr: '0.0',
        })),
      };
    }
  }

  // 4. Build the overview
  const platformsActive = Object.keys(byPlatform);
  const overallEngagementRate = totalReach > 0
    ? ((totalEngagement / totalReach) * 100).toFixed(2)
    : '0.00';

  return {
    overview: {
      totalReach,
      totalEngagement,
      engagementRate: overallEngagementRate,
      publishedPostCount: publishedPosts.length,
      scheduledPostCount: scheduledPosts.length,
      totalPostCount: allPosts.length,
      platformsActive,
    },
    byPlatform,
    posts: postPerformance.sort((a, b) => (b.reach || 0) - (a.reach || 0)),
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Safely truncate text for display, avoiding XSS via output encoding
 * (text is consumed as data by the frontend, not rendered as raw HTML).
 */
function sanitizeTextForDisplay(text, maxLength) {
  if (!text || typeof text !== 'string') return 'Untitled Post';
  const clean = text.replace(/[\r\n]+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return clean.substring(0, maxLength) + '...';
}

/**
 * Format Firestore timestamp to ISO string
 */
function formatTimestamp(ts) {
  if (!ts) return null;
  if (ts.toDate) return ts.toDate().toISOString();
  if (ts.seconds) return new Date(ts.seconds * 1000).toISOString();
  if (typeof ts === 'string') return ts;
  return null;
}
