---
name: manage-meta-ads
version: 2.0.0
description: Manages Meta Ads via the Facebook Graph API v21. Supports account discovery, catalog enumeration, and full sequential campaign creation (Campaign → Ad Set → Creative → Ad). Also retrieves performance insights.
metadata: {
  "clawdbot": { "emoji": "📊", "requires": { "bins": ["node"] } },
  "entrypoint": "node manage-ads.js"
}
---

# 📊 Meta Ads Manager Skill

Full-lifecycle Meta Ads management: discover account context, enumerate product catalogs, and create complete campaign structures in a single chained call.

## Parameters

- **action** (string, required): The operation to perform. One of: `"fetch_account_info"`, `"fetch_catalogs"`, `"create_full_campaign"`, `"get_report"`.
- **adAccountId** (string, optional): The Meta Ad Account ID (e.g., `"act_1234567890"`). Falls back to the `TARGET_META_AD_ACCOUNT` environment variable.

### Parameters for `fetch_account_info`
_Fetches account currency, timezone, and all connected Facebook Pages + Instagram Business Accounts._
No additional parameters required.

### Parameters for `fetch_catalogs`
_Lists all product catalogs and their product sets associated with the ad account._
No additional parameters required.

### Parameters for `create_full_campaign`
_Creates the full ad hierarchy: Campaign → Ad Set → Ad Creative → Ad. All IDs are chained internally._

- **campaignName** (string, optional): Descriptive campaign name (e.g., `"Acme — Traffic — Entrepreneurs — Jun 2026"`).
- **adSetName** (string, optional): Ad set name. Defaults to `"[campaignName] — Ad Set"`.
- **objective** (string, optional): Campaign objective. One of: `"OUTCOME_TRAFFIC"`, `"OUTCOME_LEADS"`, `"OUTCOME_ENGAGEMENT"`, `"OUTCOME_SALES"`, `"OUTCOME_AWARENESS"`. Defaults to `"OUTCOME_TRAFFIC"`.
- **budgetType** (string, optional): `"daily"` (default) or `"lifetime"`. Use `"lifetime"` for fixed total-spend campaigns (e.g., `"$500 campaign"`).
- **dailyBudget** (number, optional): Daily budget in major currency units (e.g., `50` for $50/day). Used when `budgetType` is `"daily"`.
- **lifetimeBudget** (number, optional): Total lifetime budget in major currency units (e.g., `500` for $500 over 30 days). Used when `budgetType` is `"lifetime"`.
- **status** (string, optional): Initial campaign status. Always defaults to `"PAUSED"` for review safety.
- **adFormat** (string, optional): `"single_image"` (default) or `"carousel"`.
- **adCopy** (string, optional): Primary text body of the ad. Write high-converting marketing copy.
- **adHeadline** (string, optional): Bold link preview headline.
- **adCta** (string, optional): CTA button type. One of: `"LEARN_MORE"`, `"SIGN_UP"`, `"SHOP_NOW"`, `"BOOK_TRAVEL"`, `"APPLY_NOW"`, `"CONTACT_US"`, `"DOWNLOAD"`, `"GET_OFFER"`. Defaults to `"LEARN_MORE"`.
- **adLink** (string, optional): Destination URL. Defaults to company website.
- **adImageUrl** (string, optional): Public CDN URL of the generated ad image (1.91:1 aspect ratio for feed).
- **carouselCards** (array, optional): Array of card objects for carousel format. Each card: `{ imageUrl, headline, description, link }`.
- **ageMin** (number, optional): Minimum target age. Defaults to 18.
- **ageMax** (number, optional): Maximum target age. Defaults to 65.
- **genders** (array, optional): `[1]` for men only, `[2]` for women only. Omit for both.
- **countries** (array, optional): ISO country codes (e.g., `["US", "CA"]`). Defaults to `["US"]`.
- **interests** (array, optional): Natural language interest keywords (e.g., `["Entrepreneurship", "Freelancing", "MacBook"]`). IDs are resolved automatically.
- **pageId** (string, optional): Facebook Page ID override. Falls back to `TARGET_FACEBOOK_PAGE` env var.
- **instagramActorId** (string, optional): Instagram Business Account ID for Instagram placements. Falls back to `TARGET_INSTAGRAM_PAGE` env var.
- **catalogId** (string, optional): Product catalog ID for Dynamic Product Ads (DPA). Use `fetch_catalogs` to discover available catalogs.
- **productSetId** (string, optional): Product set ID within the catalog. Required when `catalogId` is set.

### Parameters for `get_report`
_Fetches performance insights for the ad account._

- **datePreset** (string, optional): Time window. One of: `"today"`, `"yesterday"`, `"last_7d"`, `"last_14d"`, `"last_30d"`. Defaults to `"last_30d"`.

## Required Environment Variables

- `META_AD_AUTOMATION_ACCESS_TOKEN` — OAuth access token for Meta Ads API (injected from user authorizations).
- `TARGET_META_AD_ACCOUNT` — Default ad account ID (e.g., `act_1234567890`).
- `TARGET_FACEBOOK_PAGE` — Default Facebook Page ID (optional, auto-resolved if missing).
- `TARGET_INSTAGRAM_PAGE` — Default Instagram Business Account ID (optional).
