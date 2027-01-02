// A real round trip with QuakeShield Desk, a site another team deployed. It needs the internet, so it is not part of CI.
// node e2e/peer.mjs [our address]
import { chromium } from '@playwright/test';
import { existsSync, writeFileSync } from 'node:fs';
const us = (process.argv[2] ?? 'https://make-india-safe.anchit-tandon.com').replace(/\/$/, ''), peer = 'https://ngominhtam1998.github.io/quakeshield-desk', local = '/opt/pw-browsers/chromium';
const browser = await chromium.launch(existsSync(local) ? { executablePath: local } : {}), record = { at: new Date().toISOString(), us, peer };
async function call(from, runtime, bridge, name, args) {
  const page = await browser.newPage(); const errors = []; page.on('console', (m) => m.type() === 'error' && errors.push(m.text())); await page.goto(from);
  try {
    return await page.evaluate(async ({ runtime, bridge, name, args }) => {
      const { ActionBridgeClient } = await import(runtime), b = new ActionBridgeClient(bridge, 'Peer'); await b.connect(); const sentAt = new Date().toISOString(), discovered = (await b.request('catalog')).map((x) => `${x.name} (${x.effect})`), request = { name, requestId: crypto.randomUUID(), args };
      const response = await b.request('execute', request), refused = await b.request('execute', { name: 'publish_public_advisory', requestId: crypto.randomUUID(), args: {} }).then(() => 'IT WORKED', (e) => e.message); b.dispose(); return { caller: location.origin, bridge, discovered, sentAt, request, answeredAt: new Date().toISOString(), response, unsharedActionRefused: refused };
    }, { runtime, bridge, name, args });
  } catch (e) { return { failed: e.message.split('\n')[0], errors }; } finally { await page.close(); }
}
const mine = (await (await fetch(`${us}/bridge/bridge-actions.js`)).text()).includes('list_agents') ? ['list_agents', { id: 'emergency_guidance_agent' }] : ['get_safety_network_state', {}];
[record.weCallThem, record.theyCallUs] = await Promise.all([call(`${us}/agentic-web`, `${us}/runtime/action-transport.js`, `${peer}/bridge/action-bridge.html`, 'get_air_wildfire_aqi', { lat: 28.6, lon: 77.2 }), call(`${peer}/`, `${peer}/runtime/action-transport.js`, `${us}/bridge/action-bridge.html`, ...mine)]);
await browser.close(); const text = JSON.stringify(record, null, 2); if (process.argv[3]) writeFileSync(process.argv[3], `${text}\n`); console.log(text);
process.exit(record.weCallThem.failed || record.theyCallUs.failed ? 1 : 0);
