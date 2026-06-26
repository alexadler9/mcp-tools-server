import express from "express";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import {
  getRunningPriceWatchSymbols,
  restorePriceWatchSchedulers,
  startPriceWatch,
  stopPriceWatch,
} from "./priceWatchScheduler.js";
import { getPriceWatchSummary } from "./priceWatchSummary.js";
import { searchRecentCommits } from "./pipelineCommitSearch.js";
import { summarizeText } from "./pipelineTextSummary.js";
import { saveNoteToFile } from "./pipelineNoteStorage.js";

type GitHubCommit = {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: {
      name: string;
      date: string;
    };
  };
};

/**
 * Загружает последние коммиты публичного GitHub-репозитория.
 */
async function loadRecentCommits(
  owner: string,
  repo: string,
  limit: number,
): Promise<GitHubCommit[]> {
  const url = new URL(`https://api.github.com/repos/${owner}/${repo}/commits`);
  url.searchParams.set("per_page", limit.toString());

  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "mcp-tools-server",
    },
  });

  if (!response.ok) {
    const body = await response.text();

    throw new Error(
      `GitHub API request failed: ${response.status} ${response.statusText}. ${body}`,
    );
  }

  return (await response.json()) as GitHubCommit[];
}

/**
 * Формирует короткий текстовый результат для MCP-клиента.
 */
function formatCommits(owner: string, repo: string, commits: GitHubCommit[]): string {
  if (commits.length === 0) {
    return `No commits found for ${owner}/${repo}`;
  }

  const lines = commits.map((commit, index) => {
    const shortSha = commit.sha.slice(0, 7);
    const firstMessageLine = commit.commit.message.split("\n")[0];
    const author = commit.commit.author.name;
    const date = commit.commit.author.date;

    return `${index + 1}. ${shortSha} — ${firstMessageLine}\n   Author: ${author}\n   Date: ${date}\n   URL: ${commit.html_url}`;
  });

  return `Recent commits for ${owner}/${repo}:\n\n${lines.join("\n\n")}`;
}

const app = express();
app.use(express.json());

function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "mcp-tools-server",
    version: "1.0.0",
  });

  server.registerTool(
    "echo",
    {
      description: "Returns the same text that was provided in input. Used to verify that the MCP server works",
      inputSchema: {
        text: z.string().describe("Text that should be returned back to the client"),
      },
    },
    async ({ text }) => {
      return {
        content: [
          {
            type: "text",
            text: `Echo: ${text}`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_recent_commits",
    {
      description:
        "Returns recent commits from a public GitHub repository. Use this tool when you need to inspect the latest repository activity",
      inputSchema: {
        owner: z.string().describe("GitHub repository owner, for example 'JetBrains'"),
        repo: z.string().describe("GitHub repository name, for example 'kotlin'"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(10)
          .default(5)
          .describe("Maximum number of commits to return. Must be from 1 to 10"),
      },
    },
    async ({ owner, repo, limit }) => {
      const commits = await loadRecentCommits(owner, repo, limit);
      const result = formatCommits(owner, repo, commits);

      return {
        content: [
          {
            type: "text",
            text: result,
          },
        ],
      };
    },
  );
  
   server.registerTool(
    "start_price_watch",
    {
      title: "Start Price Watch",
      description: "Starts periodic price monitoring for a market symbol and stores snapshots in JSON",
      inputSchema: {
        symbol: z.string().describe("Market symbol, for example BTCUSDT"),
        intervalSeconds: z.number()
          .int()
          .min(10)
          .max(3600)
          .describe("Collection interval in seconds, from 10 to 3600"),
      },
    },
    async ({ symbol, intervalSeconds }) => {
      const result = await startPriceWatch({
        symbol,
        intervalSeconds,
      });

      return {
        content: [
          {
            type: "text",
            text: [
              result.message,
              result.firstSnapshot
                ? `First snapshot: ${result.firstSnapshot.symbol} = ${result.firstSnapshot.price} at ${result.firstSnapshot.checkedAt}`
                : undefined,
              `Running watches: ${getRunningPriceWatchSymbols().join(", ") || "none"}`,
            ].filter(Boolean).join("\n"),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_price_watch_summary",
    {
      title: "Get Price Watch Summary",
      description: "Returns aggregated summary for collected price snapshots",
      inputSchema: {
        symbol: z.string().describe("Market symbol, for example BTCUSDT"),
      },
    },
    async ({ symbol }) => {
      const result = await getPriceWatchSummary(symbol);

      return {
        content: [
          {
            type: "text",
            text: result.summaryText,
          },
        ],
      };
    },
  );

  server.registerTool(
    "stop_price_watch",
    {
      title: "Stop Price Watch",
      description: "Stops periodic price monitoring and removes stored watch state",
      inputSchema: {
        symbol: z.string().describe("Market symbol, for example BTCUSDT"),
      },
    },
    async ({ symbol }) => {
      const result = await stopPriceWatch(symbol);

      return {
        content: [
          {
            type: "text",
            text: result.message,
          },
        ],
      };
    },
  );
  
    server.registerTool(
    "search_recent_commits",
    {
      title: "Search Recent Commits",
      description: "Searches recent commits for a public GitHub repository.",
      inputSchema: {
        owner: z.string().describe("Repository owner, for example JetBrains"),
        repo: z.string().describe("Repository name, for example kotlin"),
        limit: z.number()
          .int()
          .min(1)
          .max(20)
          .describe("Number of commits to fetch, from 1 to 20"),
      },
    },
    async ({ owner, repo, limit }) => {
      const result = await searchRecentCommits({
        owner,
        repo,
        limit,
      });

      return {
        content: [
          {
            type: "text",
            text: result.rawText,
          },
        ],
      };
    },
  );

  server.registerTool(
    "summarize_text",
    {
      title: "Summarize Text",
      description: "Creates a short deterministic summary for provided text.",
      inputSchema: {
        title: z.string().describe("Summary title"),
        sourceText: z.string().describe("Source text to summarize"),
      },
    },
    async ({ title, sourceText }) => {
      const result = summarizeText({
        title,
        sourceText,
      });

      return {
        content: [
          {
            type: "text",
            text: result.summaryText,
          },
        ],
      };
    },
  );

  server.registerTool(
    "save_note_to_file",
    {
      title: "Save Note To File",
      description: "Saves provided note content to a Markdown file.",
      inputSchema: {
        title: z.string().describe("Note title used for file name"),
        content: z.string().describe("Markdown content to save"),
      },
    },
    async ({ title, content }) => {
      const result = await saveNoteToFile({
        title,
        content,
      });

      return {
        content: [
          {
            type: "text",
            text: [
              "Note saved successfully.",
              `File path: ${result.filePath}`,
              "",
              "Saved content:",
              result.content,
            ].join("\n"),
          },
        ],
      };
    },
  );

  return server;
}

app.get("/", (_req, res) => {
  res.json({
    service: "mcp-tools-server",
    status: "ok",
	tools: [
	  "echo",
	  "get_recent_commits",
	  "start_price_watch",
	  "get_price_watch_summary",
	  "stop_price_watch",
	  "search_recent_commits",
	  "summarize_text",
	  "save_note_to_file",
	],
  });
});

app.post("/mcp", async (req, res) => {
  const server = createMcpServer();

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    transport.close();
    server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

const port = Number(process.env.PORT ?? 3000);

app.listen(port, "0.0.0.0", () => {
  console.log(`mcp-tools-server is running on port ${port}`);

  restorePriceWatchSchedulers()
    .then((count) => {
      console.log(`[price-watch] restored watches: ${count}`);
    })
    .catch((error) => {
      console.error("[price-watch] failed to restore watches", error);
    });
});