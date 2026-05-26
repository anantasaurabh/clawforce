# Meta Ads AI Integration Spec (MCP Server)

This document outlines the technical specification for connecting to and executing commands via Meta's **Model Context Protocol (MCP) Server** for automated ad operations.

---

## 1. Authentication & Endpoints

Integration relies on Meta's SSE (Server-Sent Events) HTTP transport layer using a long-lived user OAuth access token.

- **Required OAuth Scopes**: `public_profile`, `ads_management`, `ads_read`, `business_management`
- **MCP Server Base URL**: `https://mcp.facebook.com/ads`
- **SSE Transport Endpoint**: `https://mcp.facebook.com/ads/sse`

---

## 2. Server Capabilities & Tools

Meta's MCP server dynamically exposes capabilities based on the authenticated user's permissions:

| Capability | Access | Description |
| :--- | :---: | :--- |
| **Comprehensive Reporting** | Read | Retrieve performance analytics, campaign details, and metrics. |
| **Campaign Management** | Write | Programmatic creation and editing of campaigns, ad sets, and ads. |
| **Catalog Management** | Write | Create catalogs, ingest product data feeds, and diagnose item visibility. |
| **Signal Diagnostics** | Read | Retrieve signal health analytics and optimization recommendations. |
| **Help & Troubleshooting**| Read | Search Meta Business Help Center resources using natural language. |

---

## 3. Integration Lifecycle (TypeScript)

### Step A: Establish SSE Connection
Initialize the `@modelcontextprotocol/sdk` SSE transport layer passing the OAuth token in headers.

```typescript
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";

async function connectToMetaMCP(userAccessToken: string): Promise<Client> {
  const transport = new SSEClientTransport(
    new URL("https://mcp.facebook.com/ads/sse"), 
    {
      headers: {
        "Authorization": `Bearer ${userAccessToken}`,
        "Content-Type": "application/json"
      }
    }
  );

  const mcpClient = new Client(
    { name: "clawforce-meta-integration", version: "1.0.0" },
    { capabilities: { tools: {} } }
  );

  await mcpClient.connect(transport);
  console.log("Connected to Meta Ads MCP Server!");
  return mcpClient;
}
```

### Step B: Map Capabilities to LLM Function Calling
Retrieve available tools and format them into the function calling schema expected by the LLM.

```typescript
async function getLLMCompatibleTools(mcpClient: Client) {
  const mcpTools = await mcpClient.listTools();
  return mcpTools.tools.map(tool => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema
    }
  }));
}
```

### Step C: Execute Write Operations (Preview Flow)
> [!IMPORTANT]
> **Safety Protocol**: Never execute write operations (e.g. creating/editing campaigns) blindly. 
> 1. LLM issues a tool request with parameters.
> 2. Node service parses parameters and displays them to the user for review.
> 3. Once explicitly authorized, forward the call to Meta's MCP server.

```typescript
async function executeMetaTool(mcpClient: Client, toolName: string, args: any) {
  try {
    const result = await mcpClient.callTool({
      name: toolName,
      arguments: args
    });
    return result; // Live Campaign ID or execution status
  } catch (error) {
    console.error(`Meta API Call Failed: ${error.message}`);
    throw error;
  }
}
```