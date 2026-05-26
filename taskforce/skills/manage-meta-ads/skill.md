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
- **campaignName** (string, optional): The name of the campaign to create (Required if action is "create_campaign").
- **objective** (string, optional): The campaign objective (e.g., "OUTCOME_TRAFFIC", "OUTCOME_LEADS", "OUTCOME_SALES"). Defaults to "OUTCOME_TRAFFIC".
- **dailyBudget** (number, optional): Daily budget in cents/micros or standard currency units depending on account settings (e.g., 500 for 5.00 budget).
- **status** (string, optional): The default starting status of the campaign ("PAUSED" or "ACTIVE"). Defaults to "PAUSED".

## Required Environment Variables

- `META_AD_AUTOMATION_ACCESS_TOKEN` — Injected OAuth access token for Meta Ads API.
