---
name: manage-meta-ads
version: 1.0.0
description: Manages Meta ad campaigns and retrieves performance reports via the Facebook Graph API.
metadata: {
  "clawdbot": { "emoji": "📊", "requires": { "bins": ["node"] } },
  "entrypoint": "node manage-ads.js"
}
---

# 📊 Meta Ads Manager Skill

This tool allows the agent to create Meta Ad campaigns or retrieve performance metrics for a specified Meta Ad Account.

## Parameters

- **action** (string, required): The action to perform. Can be "create_campaign" or "get_report".
- **adAccountId** (string, required): The target Meta Ad Account ID (e.g., "act_12345678").
- **campaignName** (string, optional): The name of the campaign to create.
- **adSetName** (string, optional): The name of the Ad Set to create.
- **objective** (string, optional): The campaign objective (e.g., "OUTCOME_TRAFFIC", "OUTCOME_LEADS", "OUTCOME_SALES"). Defaults to "OUTCOME_TRAFFIC".
- **dailyBudget** (number, optional): Daily budget in the standard currency amount (e.g., 10 for $10.00 / 10 INR).
- **status** (string, optional): The default starting status of the campaign ("PAUSED" or "ACTIVE"). Defaults to "PAUSED".
- **adCopy** (string, optional): High-converting marketing copywriting for the primary text body of the ad.
- **adHeadline** (string, optional): Bold headline for the link preview (title).
- **adCta** (string, optional): Designated call-to-action button (e.g., "LEARN_MORE", "SIGN_UP", "SHOP_NOW", "BOOK_TRAVEL", "APPLY_NOW").
- **adLink** (string, optional): Custom destination link URL (e.g., "https://reeligo.com/business").
- **adImageUrl** (string, optional): CDN URL of the generated visual asset to be displayed in the ad.
- **ageMin** (number, optional): Minimum age limit for targeting (e.g., 18).
- **ageMax** (number, optional): Maximum age limit for targeting (e.g., 65).
- **genders** (array of numbers, optional): Targeted genders (1 for Men, 2 for Women, or omitted for Both).
- **countries** (array of strings, optional): Geotargeting countries (e.g., `["US"]`). Defaults to `["US"]`.
- **interests** (array of strings, optional): Natural language interest segments to target (e.g., `["Entrepreneurship", "MacBook"]`). Official IDs are resolved automatically in real-time.

## Required Environment Variables

- `META_AD_AUTOMATION_ACCESS_TOKEN` — Injected OAuth access token for Meta Ads API.
