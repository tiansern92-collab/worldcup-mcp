/**
 * MCP handshake test: launches the server over stdio, lists tools, calls both,
 * and validates each response against the tool contract (the same shape the
 * Cowork artifact checks). Exit non-zero on any failure.
 *   npm run handshake
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
// Launch the COMPILED server with plain node (robust cross-platform).
// `npm run handshake` builds first.
const serverEntry = resolve(here, '..', 'dist', 'server.js');

const fail: string[] = [];
const check = (cond: boolean, msg: string) => {
  if (!cond) fail.push(msg);
};

function unwrap(result: any): any {
  if (result?.structuredContent) return result.structuredContent;
  try {
    return JSON.parse(result.content[0].text);
  } catch {
    return null;
  }
}

function validKnockoutSlot(s: any): boolean {
  if (!s || typeof s !== 'object' || typeof s.posCode !== 'string') return false;
  if (s.decided === true) {
    return s.team && typeof s.team.name === 'string' && typeof s.team.code === 'string' &&
      ['confirmed', 'likely', 'open'].includes(s.team.confidence);
  }
  if (s.decided === false) return typeof s.feeder === 'string';
  return false;
}
function validSlot(s: any): boolean {
  if (!s || typeof s !== 'object' || typeof s.posCode !== 'string') return false;
  if (s.decided === true) {
    return (
      s.team &&
      typeof s.team.name === 'string' &&
      typeof s.team.code === 'string' &&
      ['confirmed', 'likely', 'open'].includes(s.team.confidence)
    );
  }
  if (s.decided === false) {
    return Array.isArray(s.eligibleGroups) && s.eligibleGroups.length > 0;
  }
  return false;
}

async function main(): Promise<void> {
  const transport = new StdioClientTransport({
    command: process.execPath, // node
    args: [serverEntry],
    env: { ...process.env } as Record<string, string>,
  });

  const client = new Client({ name: 'handshake-test', version: '1.0.0' });
  await client.connect(transport);

  // ---- list tools ----
  const tools = await client.listTools();
  const names = tools.tools.map((t) => t.name);
  console.log('tools:', names.join(', '));
  check(names.includes('get_round_of_32'), 'missing tool get_round_of_32');
  check(names.includes('get_group_standings'), 'missing tool get_group_standings');

  // ---- get_round_of_32 ----
  const ro32 = unwrap(await client.callTool({ name: 'get_round_of_32', arguments: {} }));
  check(!!ro32, 'get_round_of_32 returned nothing parseable');
  if (ro32) {
    check(Array.isArray(ro32.matches), 'ro32.matches is not an array');
    check(ro32.matches?.length === 16, `ro32 has ${ro32.matches?.length} matches (expected 16)`);
    check(typeof ro32.fetchedAt === 'string', 'ro32.fetchedAt missing');
    check(typeof ro32.stale === 'boolean', 'ro32.stale missing');
    for (const m of ro32.matches ?? []) {
      check(typeof m.match === 'number', `match number missing on ${JSON.stringify(m).slice(0, 60)}`);
      check(validSlot(m.slotA), `invalid slotA on match ${m.match}`);
      check(validSlot(m.slotB), `invalid slotB on match ${m.match}`);
    }
  }

  // ---- get_group_standings ----
  const gs = unwrap(await client.callTool({ name: 'get_group_standings', arguments: {} }));
  check(!!gs, 'get_group_standings returned nothing parseable');
  if (gs) {
    for (const L of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L']) {
      check(Array.isArray(gs[L]), `standings group ${L} is not an array`);
    }
  }

  // ---- get_knockout_results ----
  check(names.includes('get_knockout_results'), 'missing tool get_knockout_results');
  const ko = unwrap(await client.callTool({ name: 'get_knockout_results', arguments: {} }));
  check(!!ko, 'get_knockout_results returned nothing parseable');
  if (ko) {
    const counts: Record<string, number> = { r16: 8, qf: 4, sf: 2, third: 1, final: 1 };
    for (const [round, n] of Object.entries(counts)) {
      const arr = ko.rounds?.[round];
      check(Array.isArray(arr) && arr.length === n, `knockout.${round} should have ${n} (got ${arr?.length})`);
      for (const m of arr ?? []) {
        check(typeof m.match === 'number', `knockout ${round} match number missing`);
        check(['scheduled', 'live', 'finished'].includes(m.status), `knockout ${round} bad status ${m.status}`);
        check(validKnockoutSlot(m.slotA), `knockout ${round} #${m.match} bad slotA`);
        check(validKnockoutSlot(m.slotB), `knockout ${round} #${m.match} bad slotB`);
        if (m.status !== 'finished') check(m.winnerCode == null, `knockout ${round} #${m.match} winner set while not finished`);
      }
    }
    check(typeof ko.fetchedAt === 'string', 'knockout.fetchedAt missing');
    check(typeof ko.stale === 'boolean', 'knockout.stale missing');
  }

  await client.close();

  if (fail.length) {
    console.error(`\n❌ HANDSHAKE FAILED (${fail.length}):`);
    for (const f of fail) console.error('   - ' + f);
    process.exitCode = 1;
    return;
  }
  console.log('\n✅ HANDSHAKE PASSED: tools listed, both called, RO32 has 16 valid matches, standings keyed A–L.');
}

main().catch((err) => {
  console.error('handshake error:', err);
  process.exitCode = 1;
});
