#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { WorldCupService, providerFromEnv } from './service.js';
import { loadDotEnv } from './env.js';

/**
 * Registers under the server slug "worldcup" (set by the MCP host config key).
 * Tools are therefore exposed to Cowork as:
 *   mcp__worldcup__get_group_standings
 *   mcp__worldcup__get_round_of_32
 */
export const SERVER_SLUG = 'worldcup';

async function main(): Promise<void> {
  loadDotEnv();

  const service = new WorldCupService(providerFromEnv());

  const server = new McpServer({
    name: SERVER_SLUG,
    version: '1.0.0',
  });

  server.registerTool(
    'get_group_standings',
    {
      title: '2026 WC group standings',
      description:
        'Live 2026 FIFA World Cup group standings, keyed by group letter A–L. ' +
        'Each value is an array ordered by rank with played/points/GD and a ' +
        'confidence flag (confirmed | likely | open). Includes stale/fetchedAt.',
      inputSchema: {},
    },
    async () => {
      const { standings, stale, fetchedAt, source } =
        await service.getGroupStandings();
      // Contract: top-level keys A–L; stale/fetchedAt carried alongside.
      const payload = { ...standings, stale, fetchedAt, source };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload) }],
        structuredContent: payload,
      };
    },
  );

  server.registerTool(
    'get_round_of_32',
    {
      title: '2026 WC Round of 32 bracket',
      description:
        'The 16 Round-of-32 matches with fixed bracket positions. Each match has ' +
        'posA/posB labels and slotA/slotB that are either decided (with team) or ' +
        'undecided (with eligibleGroups). Includes stale/fetchedAt.',
      inputSchema: {},
    },
    async () => {
      const { matches, stale, fetchedAt } = await service.getRoundOf32();
      const payload = { matches, stale, fetchedAt };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload) }],
        structuredContent: payload,
      };
    },
  );

  server.registerTool(
    'get_knockout_results',
    {
      title: '2026 WC knockout results (R16 → final)',
      description:
        'The actual knockout tree: rounds.{r16,qf,sf,third,final}. Each match has ' +
        'slotA/slotB (decided with team, or placeholder feeder), status ' +
        '(scheduled|live|finished), score {a,b,(duration,penalties)} and winnerCode ' +
        '(set when finished). Bracket wiring follows the official 2026 map; results ' +
        'come from the live source where played, placeholders otherwise. ' +
        'Includes stale/fetchedAt.',
      inputSchema: {},
    },
    async () => {
      const { rounds, stale, fetchedAt } = await service.getKnockoutResults();
      const payload = { rounds, stale, fetchedAt };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload) }],
        structuredContent: payload,
      };
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stderr only — stdout is the MCP channel.
  console.error(
    `[worldcup-mcp] connected over stdio (provider: ${service.sourceName})`,
  );
}

main().catch((err) => {
  console.error('[worldcup-mcp] fatal:', err);
  process.exit(1);
});
