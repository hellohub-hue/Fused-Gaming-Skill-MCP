/**
 * Fused Gaming MCP Server
 * Main entry point for the MCP server with skill loading and registration
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { SkillRegistry } from "./skill-registry.js";
import { loadConfig } from "./config.js";
import type { Skill } from "./types.js";

interface ToolDefinition {
  name: string;
  description?: string;
  inputSchema: unknown;
}

class FusedGamingMCPServer {
  private server: Server;
  private registry: SkillRegistry;
  private _tools: ToolDefinition[] = [];

  constructor() {
    this.server = new Server(
      {
        name: "fused-gaming-mcp",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );
    this.registry = new SkillRegistry();
  }

  async initialize(): Promise<void> {
    const config = loadConfig();

    // Load enabled skills
    const skillsToLoad = config.skills.enabled || [
      "algorithmic-art",
      "ascii-mockup",
      "canvas-design",
    ];

    console.log(
      `[FusedGamingMCP] Initializing ${skillsToLoad.length} skill(s)...`
    );

    for (const skillName of skillsToLoad) {
      const skill = await this.registry.loadSkill(skillName, config.auth);
      if (skill) {
        this.collectSkillTools(skill);
      }
    }

    // Register tool listing handler (MCP SDK v1.x API)
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return { tools: this._tools };
    });

    // Register tool call handler (MCP SDK v1.x API)
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const toolName = request.params.name;
      const args = request.params.arguments ?? {};

      // Find and invoke the tool handler
      for (const skill of this.registry.skills.values()) {
        if (skill.tools) {
          const tool = skill.tools.find(t => t.name === toolName);
          if (tool) {
            try {
              const result = await tool.handler(args);
              return {
                content: [
                  {
                    type: "text",
                    text:
                      typeof result === "string" ? result : JSON.stringify(result),
                  },
                ],
              };
            } catch (error) {
              const err = error instanceof Error ? error.message : String(error);
              return {
                content: [
                  {
                    type: "text",
                    text: `Error: ${err}`,
                  },
                ],
                isError: true,
              };
            }
          }
        }
      }

      throw new Error(`Unknown tool: ${toolName}`);
    });

    console.log(
      `[FusedGamingMCP] ✓ Server initialized with ${this.registry.listSkills().length} skill(s), ${this._tools.length} tool(s)`
    );
  }

  private collectSkillTools(skill: Skill): void {
    if (!skill.tools || skill.tools.length === 0) {
      console.warn(`[FusedGamingMCP] Skill '${skill.name}' has no tools`);
      return;
    }

    for (const tool of skill.tools) {
      this._tools.push({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      });
    }

    console.log(`[FusedGamingMCP] Collected ${skill.tools.length} tool(s) from '${skill.name}'`);
  }

  async run(): Promise<void> {
    await this.initialize();

    const transport = new StdioServerTransport();
    console.log("[FusedGamingMCP] Connecting to transport...");
    await this.server.connect(transport);
    console.log("[FusedGamingMCP] ✓ Server running");
  }

  async shutdown(): Promise<void> {
    await this.registry.unloadAll();
    console.log("[FusedGamingMCP] Server shutdown complete");
  }
}

// Main entry point
const serverInstance = new FusedGamingMCPServer();

process.on("SIGINT", async () => {
  console.log("[FusedGamingMCP] Shutting down gracefully...");
  await serverInstance.shutdown();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  console.log("[FusedGamingMCP] Shutting down gracefully...");
  await serverInstance.shutdown();
  process.exit(0);
});

serverInstance.run().catch((error) => {
  console.error("[FusedGamingMCP] Fatal error:", error);
  process.exit(1);
});
