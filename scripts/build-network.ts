// Writes the public agent files from their sources, and checks that they agree with the ten contracts in the engine.
// npm run network            writes them
// npm run network -- --check fails if they are out of date
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { AGENTS, CAPABILITIES, NEVER } from '../packages/engine/src/safety.ts';

const at = (p: string) => new URL(`../apps/web/public/${p}`, import.meta.url), text = (p: string) => readFileSync(at(p), 'utf8'), load = async (p: string) => import(at(p).href);
interface Tool { name: string; toolbox?: string; tools?: string[] }
const network = (await load('runtime/hocon.js')).parseHocon(text('make_india_safe.hocon')) as { tools: Tool[] }, manifest = JSON.parse(text('agent-manifest.json')) as { allowed_peers: string[]; actions: { agentTools: string[] } };
// The runtime's own registry refuses a bad definition here, so that it cannot refuse it in front of a visitor.
type Def = { name: string; inputSchema: { properties: Record<string, { properties?: object; enum?: string[] }> }; execute: unknown }; const { ActionRegistry } = await load('runtime/actions.js'), registered: Def[] = [];
for (const file of ['site-actions.js', 'bridge/bridge-actions.js']) { const registry = new ActionRegistry(); (await load(file)).registerActions({ register: ({ execute, ...def }: Def) => { registry.register({ base: 'https://make-india-safe.anchit-tandon.com', network: 'make_india_safe' }, def, execute); if (file === 'site-actions.js') registered.push({ ...def, execute }); } }); }
const ask = registered.find((a) => a.name === 'propose_safety_action')!.inputSchema.properties;
assert.deepEqual([...ask['capability']!.enum!].sort(), Object.keys(CAPABILITIES).sort(), 'an agent must be able to ask for every capability');
assert.deepEqual(Object.keys(ask['args']!.properties!).sort(), [...new Set(Object.values(CAPABILITIES).flatMap((c) => Object.keys(c.fields)))].sort(), 'the action must list every field a capability takes');

const names = manifest.actions.agentTools, agents = network.tools.map((t) => t.name);
assert.deepEqual([...agents].sort(), AGENTS.map((a) => a.id).sort(), 'the HOCON must list the ten agents of the engine');
assert.deepEqual(registered.map((a) => a.name).sort(), [...names].sort(), 'the manifest must list every site action');
for (const t of network.tools) for (const use of t.tools ?? []) assert.ok(use.startsWith('https://') ? manifest.allowed_peers.includes(new URL(use).origin) : use.startsWith('website_') ? names.includes(use.slice(8)) : agents.includes(use), `${t.name} uses ${use}, which does not exist`);
network.tools.push(...names.map((n) => ({ name: `website_${n}`, toolbox: `website_${n}` })));

const capabilities = Object.entries(CAPABILITIES).map(([name, c]) => ({ name, class: c.cls, about: c.about, needsConsent: c.consent ?? false, needsHumanReview: c.cls === 'IRREVERSIBLE', agents: c.agents, fields: c.fields }));
const files = { 'make_india_safe.network.json': network, 'agents.json': { region: 'IN', note: 'Generated from packages/engine/src/agents.ts and orchestrator.ts.', states: ['proposed', 'awaiting_consent', 'awaiting_human_review', 'approved', 'submitted', 'acknowledged', 'rejected', 'failed'], neverAllowed: NEVER, capabilities, agents: AGENTS } };
for (const [name, body] of Object.entries(files)) { const s = `${JSON.stringify(body, null, 2)}\n`; if (!process.argv.includes('--check')) writeFileSync(at(name), s); else if (text(name) !== s) { console.error(`${name} is out of date. Run npm run network.`); process.exit(1); } }
console.log(`${agents.length} agents, ${names.length} site actions, ${capabilities.length} capabilities agree.`);
