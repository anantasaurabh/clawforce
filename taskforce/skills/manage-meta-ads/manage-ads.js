import fs from 'fs';
import https from 'https';
import { URL } from 'url';

// ─── Input Parsing ────────────────────────────────────────────────────────────
let rawInput = '';
if (process.argv[2]) {
  const arg = process.argv[2];
  rawInput = fs.existsSync(arg) ? fs.readFileSync(arg, 'utf8') : arg;
} else {
  try { rawInput = fs.readFileSync(0, 'utf8'); } catch (e) {}
}

if (!rawInput || !rawInput.trim()) {
  console.log(JSON.stringify({ status: 'error', message: 'No input received.' }));
  process.exit(1);
}

// ─── HTTP Helper ──────────────────────────────────────────────────────────────
function makeRequest(urlStr, method, headers, postData = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method,
      headers
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (d) => data += d);
      res.on('end', () => resolve({ statusCode: res.statusCode, body: data }));
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

// ─── Graph API Helper ─────────────────────────────────────────────────────────
const GRAPH = 'https://graph.facebook.com/v21.0';

async function graphGet(path, accessToken, fields = '') {
  const fieldParam = fields ? `&fields=${encodeURIComponent(fields)}` : '';
  const url = `${GRAPH}/${path}?access_token=${accessToken}${fieldParam}`;
  const res = await makeRequest(url, 'GET', { Accept: 'application/json' });
  const json = JSON.parse(res.body);
  if (json.error) throw new Error(`Graph API [GET /${path}]: ${json.error.message} (code ${json.error.code})`);
  return json;
}

async function graphPost(path, accessToken, params) {
  const url = `${GRAPH}/${path}`;
  const body = new URLSearchParams({ ...params, access_token: accessToken }).toString();
  const res = await makeRequest(url, 'POST', {
    'Content-Type': 'application/x-www-form-urlencoded',
    'Content-Length': Buffer.byteLength(body)
  }, body);
  const json = JSON.parse(res.body);
  if (json.error) {
    const errMsg = `Graph API [POST /${path}]: ${json.error.message} (code ${json.error.code}, subcode ${json.error.error_subcode || 'n/a'}, type ${json.error.type || 'n/a'})`;
    // Always log to STDERR so error is visible in terminal regardless of LLM rephrasing
    console.error(`[Meta Ads] API ERROR: ${errMsg}`);
    console.error(`[Meta Ads] Full error response: ${JSON.stringify(json.error)}`);
    throw new Error(errMsg);
  }
  return json;
}

// ─── Interest Resolver ────────────────────────────────────────────────────────
async function resolveInterestIds(names, accessToken) {
  const resolved = [];
  if (!names || names.length === 0) return resolved;
  console.error(`[Meta Ads] Resolving interests: ${names.join(', ')}`);
  for (const name of names) {
    try {
      const url = `${GRAPH}/search?type=adinterest&q=${encodeURIComponent(name)}&access_token=${accessToken}`;
      const res = await makeRequest(url, 'GET', { Accept: 'application/json' });
      const json = JSON.parse(res.body);
      if (json.data && json.data.length > 0) {
        const match = json.data.find(i => i.name.toLowerCase() === name.toLowerCase()) || json.data[0];
        resolved.push({ id: match.id, name: match.name });
        console.error(`[Meta Ads] Resolved "${name}" → ${match.id} (${match.name})`);
      } else {
        console.error(`[Meta Ads] No match found for interest "${name}"`);
      }
    } catch (e) {
      console.error(`[Meta Ads] Interest resolve error for "${name}": ${e.message}`);
    }
  }
  return resolved;
}

// ─── Objective → Optimization Goal Mapping ───────────────────────────────────
const OBJECTIVE_TO_OPTIMIZATION = {
  OUTCOME_TRAFFIC:     'LINK_CLICKS',
  OUTCOME_LEADS:       'LANDING_PAGE_VIEWS', // WEBSITE destination: no pixel needed, tracks page load
  OUTCOME_ENGAGEMENT:  'POST_ENGAGEMENT',
  OUTCOME_SALES:       'OFFSITE_CONVERSIONS',
  OUTCOME_AWARENESS:   'REACH',
  OUTCOME_APP_PROMOTION: 'APP_INSTALLS'
};

const OBJECTIVE_TO_BILLING = {
  OUTCOME_TRAFFIC:     'IMPRESSIONS',
  OUTCOME_LEADS:       'IMPRESSIONS',
  OUTCOME_ENGAGEMENT:  'IMPRESSIONS',
  OUTCOME_SALES:       'IMPRESSIONS',
  OUTCOME_AWARENESS:   'IMPRESSIONS',
  OUTCOME_APP_PROMOTION: 'IMPRESSIONS'
};

// destination_type is required by Meta API v21 for certain objectives
// https://developers.facebook.com/docs/marketing-api/reference/ad-campaign-group/ad-sets
const OBJECTIVE_TO_DESTINATION_TYPE = {
  OUTCOME_LEADS:       'WEBSITE',       // Website-based lead capture (requires no special page permissions)
  OUTCOME_TRAFFIC:     'WEBSITE',
  OUTCOME_SALES:       'WEBSITE',
  OUTCOME_ENGAGEMENT:  null,            // No destination_type for engagement
  OUTCOME_AWARENESS:   null,            // No destination_type for awareness
  OUTCOME_APP_PROMOTION: 'APP'
};

// ─── Budget Calculator ────────────────────────────────────────────────────────
function computeBudget(amount, budgetType, currency) {
  // amount is in major currency units (e.g. 500 for $500)
  let cents = Math.round(amount * 100);

  // Enforce minimums
  if (currency === 'INR') {
    const minCents = 10000; // 100 INR minimum
    if (cents < minCents) {
      console.error(`[Meta Ads] Enforcing minimum INR budget of 100 INR (was ${amount}).`);
      cents = minCents;
    }
  } else {
    const minCents = 100; // $1 minimum
    if (cents < minCents) cents = minCents;
  }

  return cents;
}

// ─── Main Execution ───────────────────────────────────────────────────────────
(async () => {
  try {
    const data = JSON.parse(rawInput);
    const params = data.params || {};
    const env = data.context?.env || {};

    const action = params.action;
    let adAccountId = params.adAccountId || env.TARGET_META_AD_ACCOUNT || '';
    const accessToken = env.META_AD_AUTOMATION_ACCESS_TOKEN || env.meta_ad_automation_access_token || '';

    // Validate globals
    if (!action) {
      console.log(JSON.stringify({ status: 'error', message: "Missing required parameter 'action'." }));
      process.exit(1);
    }
    if (!accessToken) {
      console.log(JSON.stringify({ status: 'error', message: 'Missing META_AD_AUTOMATION_ACCESS_TOKEN. Please connect your Meta Ad account in Settings first.' }));
      process.exit(1);
    }

    // Normalize account ID
    if (adAccountId && !adAccountId.startsWith('act_')) {
      adAccountId = 'act_' + adAccountId;
    }

    // ── ACTION: fetch_account_info ──────────────────────────────────────────
    if (action === 'fetch_account_info') {
      if (!adAccountId) {
        console.log(JSON.stringify({ status: 'error', message: "Missing adAccountId or TARGET_META_AD_ACCOUNT for fetch_account_info." }));
        process.exit(1);
      }

      console.error(`[Meta Ads] Fetching account info for ${adAccountId}...`);

      const [accountInfo, pagesData, igData] = await Promise.all([
        graphGet(adAccountId, accessToken, 'currency,timezone_name,name,account_status'),
        graphGet('me/accounts', accessToken, 'id,name,instagram_business_account'),
        graphGet('me/accounts', accessToken, 'id,name,instagram_business_account{id,name,username}')
      ]);

      const pages = (pagesData.data || []).map(p => ({
        pageId: p.id,
        pageName: p.name,
        instagramActorId: p.instagram_business_account?.id || null,
        instagramUsername: p.instagram_business_account?.username || null
      }));

      const result = {
        status: 'success',
        adAccountId,
        accountName: accountInfo.name,
        currency: accountInfo.currency || 'USD',
        timezone: accountInfo.timezone_name || 'America/Los_Angeles',
        accountStatus: accountInfo.account_status,
        connectedPages: pages
      };

      console.log(JSON.stringify(result));
      process.exit(0);
    }

    // ── ACTION: fetch_catalogs ─────────────────────────────────────────────
    if (action === 'fetch_catalogs') {
      if (!adAccountId) {
        console.log(JSON.stringify({ status: 'error', message: "Missing adAccountId for fetch_catalogs." }));
        process.exit(1);
      }

      console.error(`[Meta Ads] Fetching product catalogs for ${adAccountId}...`);

      let catalogs = [];
      try {
        // Fetch catalogs via the Business Manager (the correct endpoint for owned catalogs)
        const meRes = await graphGet('me', accessToken, 'businesses{id,name}');
        const businesses = meRes.businesses?.data || [];
        for (const biz of businesses) {
          try {
            const catRes = await graphGet(`${biz.id}/owned_product_catalogs`, accessToken, 'id,name,product_count');
            const bizCats = (catRes.data || []).map(c => ({ id: c.id, name: c.name, productCount: c.product_count || 0 }));
            catalogs.push(...bizCats);
          } catch (bizErr) {
            console.error(`[Meta Ads] Catalog fetch for business ${biz.id} failed: ${bizErr.message}`);
          }
        }
      } catch (e) {
        console.error(`[Meta Ads] Could not fetch catalogs: ${e.message}`);
      }

      // Fetch product sets for each catalog
      const catalogsWithSets = [];
      for (const cat of catalogs) {
        let productSets = [];
        try {
          const setsRes = await graphGet(`${cat.id}/product_sets`, accessToken, 'id,name,product_count');
          productSets = (setsRes.data || []).map(s => ({ id: s.id, name: s.name, productCount: s.product_count || 0 }));
        } catch (e) {
          console.error(`[Meta Ads] Could not fetch product sets for catalog ${cat.id}: ${e.message}`);
        }
        catalogsWithSets.push({ ...cat, productSets });
      }

      console.log(JSON.stringify({
        status: 'success',
        hasCatalogs: catalogsWithSets.length > 0,
        catalogs: catalogsWithSets
      }));
      process.exit(0);
    }

    // ── ACTION: get_report ─────────────────────────────────────────────────
    if (action === 'get_report') {
      if (!adAccountId) {
        console.log(JSON.stringify({ status: 'error', message: "Missing adAccountId for get_report." }));
        process.exit(1);
      }

      console.error(`[Meta Ads] Fetching insights for ${adAccountId}...`);
      const datePreset = params.datePreset || 'last_30d';
      const fields = 'campaign_name,adset_name,impressions,clicks,spend,ctr,cpc,actions,cost_per_action_type';
      const url = `${GRAPH}/${adAccountId}/insights?fields=${encodeURIComponent(fields)}&date_preset=${datePreset}&level=ad&access_token=${accessToken}`;

      const res = await makeRequest(url, 'GET', { Accept: 'application/json' });
      const json = JSON.parse(res.body);

      if (res.statusCode === 200) {
        console.log(JSON.stringify({ status: 'success', adAccountId, datePreset, insights: json.data || [] }));
      } else {
        throw new Error(json.error?.message || `HTTP ${res.statusCode}`);
      }
      process.exit(0);
    }

    // ── ACTION: create_full_campaign ───────────────────────────────────────
    if (action === 'create_full_campaign' || action === 'create_campaign') {
      if (!adAccountId) {
        console.log(JSON.stringify({ status: 'error', message: "Missing adAccountId or TARGET_META_AD_ACCOUNT." }));
        process.exit(1);
      }

      const campaignName = params.campaignName || 'Clawforce Campaign';
      const adSetName    = params.adSetName || `${campaignName} — Ad Set`;
      const objective    = params.objective || 'OUTCOME_TRAFFIC';
      const adFormat     = params.adFormat || 'single_image'; // 'single_image' | 'carousel'
      const campaignStatus = params.status || 'PAUSED';

      // Budget
      const budgetType   = params.budgetType || 'daily'; // 'daily' | 'lifetime'
      const budgetAmount = params.lifetimeBudget || params.dailyBudget || 10;

      // Schedule — accept YYYY-MM-DD or ISO datetime strings
      // startDate defaults to now+5min, endDate defaults to +30 days for lifetime campaigns
      const parseDate = (val) => {
        if (!val) return null;
        const d = new Date(val);
        return isNaN(d.getTime()) ? null : d;
      };
      const startDateObj = parseDate(params.startDate) || new Date(Date.now() + 5 * 60 * 1000);
      const endDateObj   = parseDate(params.endDate) || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      const startTimeUnix = Math.floor(startDateObj.getTime() / 1000);
      const endTimeUnix   = Math.floor(endDateObj.getTime() / 1000);

      // Ad copy
      const adCopy     = params.adCopy || '';
      const adHeadline = params.adHeadline || '';
      const adCta      = params.adCta || 'LEARN_MORE';
      const adLink     = params.adLink || '';
      const adImageUrl = params.adImageUrl || '';

      // Carousel cards (array of {imageUrl, headline, description, link})
      const carouselCards = Array.isArray(params.carouselCards) ? params.carouselCards : [];

      // Targeting
      const ageMin    = params.ageMin ? parseInt(params.ageMin, 10) : 18;
      const ageMax    = params.ageMax ? parseInt(params.ageMax, 10) : 65;
      const genders   = Array.isArray(params.genders) ? params.genders : [];
      const countries = Array.isArray(params.countries) && params.countries.length > 0 ? params.countries : ['US'];
      const interests = Array.isArray(params.interests) ? params.interests : [];

      // Catalog / DPA
      const catalogId    = params.catalogId || '';
      const productSetId = params.productSetId || '';

      // Page / Instagram
      let pageId           = params.pageId || env.TARGET_FACEBOOK_PAGE || '';
      let instagramActorId = params.instagramActorId || env.TARGET_INSTAGRAM_PAGE || '';

      // Clean up page IDs (strip name annotations like "MyPage (123456)")
      const extractId = (val) => {
        if (!val) return '';
        const m = val.match(/\((\d+)\)/) || val.match(/^(\d+)$/);
        return m ? m[1] : val;
      };
      pageId = extractId(pageId);
      instagramActorId = extractId(instagramActorId);

      // Lifetime budget end date (30 days from now) — used for campaign-level end_time
      const endTimeIso = endDateObj.toISOString();

      // ── Step 1: Get account currency ──────────────────────────────────────
      let currency = 'USD';
      try {
        const accInfo = await graphGet(adAccountId, accessToken, 'currency');
        currency = (accInfo.currency || 'USD').toUpperCase();
        console.error(`[Meta Ads] Account currency: ${currency}`);
      } catch (e) {
        console.error(`[Meta Ads] Could not fetch currency, defaulting to USD: ${e.message}`);
      }

      const budgetCents = computeBudget(budgetAmount, budgetType, currency);

      // ── Step 2: Resolve Page ID fallback ──────────────────────────────────
      if (!pageId) {
        try {
          console.error(`[Meta Ads] No page configured, auto-resolving from /me/accounts...`);
          const pagesRes = await graphGet('me/accounts', accessToken, 'id,name');
          if (pagesRes.data && pagesRes.data.length > 0) {
            pageId = pagesRes.data[0].id;
            console.error(`[Meta Ads] Auto-resolved Page ID: ${pageId} (${pagesRes.data[0].name})`);
          }
        } catch (e) {
          console.error(`[Meta Ads] Failed to auto-resolve page: ${e.message}`);
        }
      }

      if (!pageId) {
        console.log(JSON.stringify({ status: 'error', message: 'Cannot create campaign: No Facebook Page ID is configured. Please configure a target page in Settings.' }));
        process.exit(1);
      }

      // ── Step 3: Create Campaign ───────────────────────────────────────────
      console.error(`[Meta Ads] Creating campaign "${campaignName}" (${objective})...`);

      const campaignPayload = {
        name: campaignName,
        objective,
        status: campaignStatus,
        buying_type: 'AUCTION',
        special_ad_categories: JSON.stringify([]),
        // Explicitly set bid strategy — without this, the campaign inherits the
        // account-level default which may require bid_amount (e.g. LOWEST_COST_WITH_BID_CAP)
        bid_strategy: 'LOWEST_COST_WITHOUT_CAP'
      };

      // Set budget at campaign level (CBO — Campaign Budget Optimization)
      if (budgetType === 'lifetime') {
        campaignPayload.lifetime_budget = String(budgetCents);
        campaignPayload.end_time = String(Math.floor(new Date(endTimeIso).getTime() / 1000));
      } else {
        campaignPayload.daily_budget = String(budgetCents);
      }

      const campaignRes = await graphPost(`${adAccountId}/campaigns`, accessToken, campaignPayload);
      const campaignId = campaignRes.id;
      console.error(`[Meta Ads] ✓ Campaign created: ${campaignId}`);

      // ── Step 4: Resolve interests ─────────────────────────────────────────
      const resolvedInterests = await resolveInterestIds(interests, accessToken);

      // ── Step 5: Build targeting spec ──────────────────────────────────────
      const targeting = {
        geo_locations: { countries },
        age_min: ageMin,
        age_max: ageMax
      };
      if (genders && genders.length > 0) targeting.genders = genders;
      if (resolvedInterests.length > 0) {
        targeting.flexible_spec = [{ interests: resolvedInterests }];
      }

      // ── Step 6: Create Ad Set ─────────────────────────────────────────────
      console.error(`[Meta Ads] Creating Ad Set "${adSetName}"...`);

      const optimizationGoal = OBJECTIVE_TO_OPTIMIZATION[objective] || 'LINK_CLICKS';
      const billingEvent     = OBJECTIVE_TO_BILLING[objective] || 'IMPRESSIONS';

      const adSetPayload = {
        name: adSetName,
        campaign_id: campaignId,
        optimization_goal: optimizationGoal,
        billing_event: billingEvent,
        targeting: JSON.stringify(targeting),
        status: 'PAUSED',
        start_time: String(startTimeUnix),  // Required by Meta API v21
        // Required by Meta API v21: Advantage+ Audience flag must be declared
        // as a TOP-LEVEL field on the ad set, not just inside the targeting JSON.
        // 0 = use our manual targeting, 1 = let Meta AI expand the audience
        targeting_automation: JSON.stringify({ advantage_audience: 0 })
      };

      console.error(`[Meta Ads] Ad Set payload targeting_automation: ${adSetPayload.targeting_automation}`);
      console.error(`[Meta Ads] Ad Set targeting JSON: ${adSetPayload.targeting}`);

      // end_time required at ad set level when using lifetime budget
      if (budgetType === 'lifetime') {
        adSetPayload.end_time = String(endTimeUnix);
      }

      // destination_type: required by Meta API v21 for Leads, Traffic, Sales objectives
      const destType = OBJECTIVE_TO_DESTINATION_TYPE[objective];
      if (destType) adSetPayload.destination_type = destType;

      // promoted_object: only valid for INSTANT_FORMS destination (on-Facebook lead forms)
      // Do NOT add for WEBSITE destination — it causes 'invalid parameter' error
      if (objective === 'OUTCOME_LEADS' && destType === 'INSTANT_FORMS') {
        adSetPayload.promoted_object = JSON.stringify({ page_id: pageId });
      }

      // For Sales objective with pixel (optional enhancement — skip if no pixel configured)
      // adSetPayload.promoted_object = JSON.stringify({ pixel_id: pixelId, custom_event_type: 'PURCHASE' });

      // Catalog-based DPA overrides promoted_object
      if (catalogId && productSetId) {
        adSetPayload.promoted_object = JSON.stringify({ product_catalog_id: catalogId, product_set_id: productSetId });
      }

      const adSetRes = await graphPost(`${adAccountId}/adsets`, accessToken, adSetPayload);
      const adSetId = adSetRes.id;
      console.error(`[Meta Ads] ✓ Ad Set created: ${adSetId}`);

      // ── Step 7: Resolve lead form (if leads objective) ────────────────────
      let leadFormId = '';
      if (objective === 'OUTCOME_LEADS') {
        try {
          const formsRes = await graphGet(`${pageId}/leadgen_forms`, accessToken, 'id,name,status');
          const activeForms = (formsRes.data || []).filter(f => f.status !== 'ARCHIVED');
          if (activeForms.length > 0) {
            leadFormId = activeForms[0].id;
            console.error(`[Meta Ads] Using lead form: ${leadFormId} (${activeForms[0].name})`);
          }
        } catch (e) {
          console.error(`[Meta Ads] Could not fetch lead forms: ${e.message}`);
        }
      }

      // ── Step 8: Build creative ────────────────────────────────────────────
      console.error(`[Meta Ads] Creating Ad Creative (format: ${adFormat})...`);

      let creativePayload;

      if (adFormat === 'carousel' && carouselCards.length > 0) {
        // Carousel creative
        const childAttachments = carouselCards.map(card => {
          const att = {
            link: card.link || adLink || 'https://www.facebook.com/',
            name: card.headline || adHeadline,
            description: card.description || '',
            call_to_action: { type: adCta || 'LEARN_MORE' }
          };
          if (card.imageUrl) att.picture = card.imageUrl;
          return att;
        });

        const objectStorySpec = {
          page_id: pageId,
          link_data: {
            message: adCopy,
            link: adLink || 'https://www.facebook.com/',
            child_attachments: childAttachments,
            call_to_action: { type: adCta || 'LEARN_MORE' },
            multi_share_optimized: true
          }
        };

        if (instagramActorId) objectStorySpec.instagram_actor_id = instagramActorId;

        creativePayload = {
          name: `${campaignName} — Carousel Creative`,
          object_story_spec: JSON.stringify(objectStorySpec)
        };

      } else if (catalogId && productSetId) {
        // Dynamic Product Ad (DPA) creative
        const objectStorySpec = {
          page_id: pageId,
          template_data: {
            message: adCopy || '{{product.name}}',
            link: adLink || 'https://www.facebook.com/',
            headline: adHeadline || '{{product.name}}',
            description: '{{product.description}}',
            call_to_action: { type: adCta || 'SHOP_NOW' }
          }
        };
        if (instagramActorId) objectStorySpec.instagram_actor_id = instagramActorId;

        creativePayload = {
          name: `${campaignName} — DPA Creative`,
          object_story_spec: JSON.stringify(objectStorySpec),
          product_set_id: productSetId
        };

      } else {
        // Single image creative
        const linkData = {
          message: adCopy || 'Learn more about us.',
          link: adLink || 'https://www.facebook.com/',
          call_to_action: { type: adCta || 'LEARN_MORE' }
        };
        if (adHeadline) {
          linkData.name = adHeadline;
          linkData.title = adHeadline;
        }
        if (adImageUrl) linkData.picture = adImageUrl;
        if (objective === 'OUTCOME_LEADS' && leadFormId) {
          linkData.call_to_action.value = { lead_gen_form_id: leadFormId };
        }

        const objectStorySpec = { page_id: pageId, link_data: linkData };
        if (instagramActorId) objectStorySpec.instagram_actor_id = instagramActorId;

        creativePayload = {
          name: `${campaignName} — Creative`,
          object_story_spec: JSON.stringify(objectStorySpec)
        };
      }

      const creativeRes = await graphPost(`${adAccountId}/adcreatives`, accessToken, creativePayload);
      const creativeId = creativeRes.id;
      console.error(`[Meta Ads] ✓ Creative created: ${creativeId}`);

      // ── Step 9: Create Ad ─────────────────────────────────────────────────
      console.error(`[Meta Ads] Creating Ad...`);

      const adRes = await graphPost(`${adAccountId}/ads`, accessToken, {
        name: `${campaignName} — Ad`,
        adset_id: adSetId,
        creative: JSON.stringify({ creative_id: creativeId }),
        status: 'PAUSED'
      });
      const adId = adRes.id;
      console.error(`[Meta Ads] ✓ Ad created: ${adId}`);

      // ── Final Output ──────────────────────────────────────────────────────
      const numericActId = adAccountId.replace('act_', '');
      const adsManagerUrl = `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${numericActId}&selected_campaign_ids=${campaignId}`;

      console.log(JSON.stringify({
        status: 'success',
        campaignId,
        adSetId,
        creativeId,
        adId,
        adAccountId,
        objective,
        optimizationGoal,
        adFormat,
        budgetType,
        budgetAmount,
        currency,
        targeting: {
          countries,
          ageMin,
          ageMax,
          genders,
          interests: resolvedInterests.map(i => i.name)
        },
        adsManagerUrl,
        message: [
          `Full campaign hierarchy created for "${campaignName}"`,
          `- Campaign ID: ${campaignId} (${objective})`,
          `- Ad Set ID: ${adSetId} — ${optimizationGoal}, targeting ${countries.join('+')} ages ${ageMin}-${ageMax}`,
          `- Creative ID: ${creativeId} (${adFormat})`,
          `- Ad ID: ${adId}`,
          `- Budget: ${budgetType === 'lifetime' ? `${budgetAmount} lifetime (30 days)` : `${budgetAmount}/day`} (${currency})`,
          `- Status: PAUSED — ready for review`,
          ``,
          `View in Ads Manager: ${adsManagerUrl}`
        ].join('\n')
      }));
      process.exit(0);
    }

    // ── Unknown action ─────────────────────────────────────────────────────
    console.log(JSON.stringify({
      status: 'error',
      message: `Unknown action: "${action}". Supported actions: fetch_account_info, fetch_catalogs, create_full_campaign, get_report`
    }));
    process.exit(1);

  } catch (err) {
    // Log to stderr so error is always visible in terminal
    console.error(`[Meta Ads] FATAL: ${err.message}`);
    console.log(JSON.stringify({
      status: 'error',
      message: `Meta Ads skill error: ${err.message}`
    }));
    process.exit(1);
  }
})();
