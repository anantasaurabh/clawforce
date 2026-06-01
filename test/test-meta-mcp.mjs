import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";

// Ensure you replace these with your actual Meta testing credentials
const ACCESS_TOKEN = "YOUR_META_ACCESS_TOKEN";
const AD_ACCOUNT_ID = "act_1234567890"; // Must start with 'act_'

async function testMetaMCP() {
    console.log("1. Initializing connection to Meta MCP...");

    // Meta's official MCP server endpoint
    const transport = new SSEClientTransport(
        new URL("https://mcp.facebook.com/ads/sse"),
        {
            headers: {
                "Authorization": `Bearer ${ACCESS_TOKEN}`,
                "Content-Type": "application/json"
            }
        }
    );

    const client = new Client(
        { name: "clawforce-quick-test", version: "1.0.0" },
        { capabilities: { tools: {} } }
    );

    await client.connect(transport);
    console.log("✅ Connected securely to Meta's Ads MCP Server.");

    console.log("\n2. Sending payload to create a draft campaign...");

    try {
        // Calling the campaign creation tool
        // The MCP translates this JSON into a live Meta Marketing API call
        const result = await client.callTool({
            name: "create_campaign",
            arguments: {
                access_token: ACCESS_TOKEN,
                account_id: AD_ACCOUNT_ID,
                name: "Clawforce_MCP_Test_Campaign_01",
                objective: "OUTCOMES_CONVERSIONS", // e.g., ODAX outcome-based objectives
                status: "PAUSED", // Safety default: campaign will not spend money
                special_ad_categories: ["NONE"]
            }
        });

        console.log("✅ Success! Here is what the MCP created in Meta:");
        console.log(JSON.stringify(result, null, 2));
        console.log("\n👉 You can now check your Facebook Ads Manager to see this draft campaign.");

    } catch (error) {
        console.error("❌ MCP Tool Error:", error.message);
    } finally {
        // Clean up connection
        process.exit(0);
    }
}

testMetaMCP();