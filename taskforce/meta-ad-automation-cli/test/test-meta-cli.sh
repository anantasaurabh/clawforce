#!/bin/bash

echo "🚀 Starting Clawforce Meta CLI Test..."

# Load local environment variables if .env exists
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" &>/dev/null && pwd)"
if [ -f "$SCRIPT_DIR/../.env" ]; then
    echo "📝 Loading configuration from local .env..."
    export $(grep -v '^#' "$SCRIPT_DIR/../.env" | xargs)
elif [ -f ".env" ]; then
    echo "📝 Loading configuration from local .env..."
    export $(grep -v '^#' .env | xargs)
fi

# 1. Verify Installation
if ! command -v meta &> /dev/null; then
    echo "❌ Meta CLI is not installed. Please make sure the venv is activated."
    exit 1
fi

echo "✅ Meta CLI installed: $(meta --version)"

# 2. Check Authentication
# The CLI requires ACCESS_TOKEN and AD_ACCOUNT_ID environment variables.
echo "🔐 Checking authentication..."
if [ -z "$ACCESS_TOKEN" ]; then
    echo "⚠️ Warning: ACCESS_TOKEN environment variable is not set."
    echo "Please set it in your local .env file or run: export ACCESS_TOKEN='your_facebook_token'"
fi

if [ -z "$AD_ACCOUNT_ID" ]; then
    echo "⚠️ Warning: AD_ACCOUNT_ID environment variable is not set."
    echo "Please set it in your local .env file or run: export AD_ACCOUNT_ID='act_1234567890'"
fi

meta auth status

# 3. Test Read Access
echo "📊 Fetching recent campaigns..."
# Fetching insights as JSON format
meta --output json ads campaign list > clawforce_campaigns.json
echo "✅ Saved current campaigns to clawforce_campaigns.json"

# 4. Test Write Access (Creates a PAUSED draft)
echo "🏗️ Creating a test campaign..."
# Note: Every campaign created via the CLI lands in PAUSED status by default, ensuring safety.
meta --output json ads campaign create \
  --name "Clawforce_CLI_Test_01" \
  --objective outcome_traffic \
  --daily-budget 50000 \
  > clawforce_draft_result.json

echo "✅ Draft campaign created successfully! Details saved to clawforce_draft_result.json."
echo "👉 Check your Meta Ads Manager UI to see the new paused campaign."