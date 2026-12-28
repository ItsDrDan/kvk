// Run: node test/test-profile.js   (nothing is sent)
import fs from 'node:fs'; import worker from '../src/index.js'; import { Chat } from '../src/chat.js'; import { about, presence } from '../src/profile.js';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok: ' : 'FAIL: ') + m); };
const env = { PLANNER_URL: fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8').match(/^PLANNER_URL = "(.+)"/m)[1], DISCORD_TOKEN: 't', DISCORD_APP_ID: '42' }, state = presence(env).activities[0].state;
ok(about(env).includes(env.PLANNER_URL) && about(env).length <= 400, 'the description has the link and fits: ' + about(env).length + ' of 400'); ok(state.includes('kingdom174.') && state.length <= 128, 'the status fits: ' + state);
ok(!/http/.test(about({})) && !presence({}).activities.length, 'no website, no link');
const sent = [], chat = new Chat({}, env); await chat.hear({ send: (x) => sent.push(JSON.parse(x)) }, JSON.stringify({ op: 10, d: { heartbeat_interval: 1e9 } })); clearTimeout(chat.first);
ok(sent[0].op === 2 && sent[0].d.presence.activities[0].type === 4 && sent[0].d.presence.status === 'online', 'the status goes out with the login');
const calls = []; let good = true; globalThis.fetch = async (u, o) => { calls.push([o.method, u, JSON.parse(o.body)]); return new Response('{}', { status: /@me/.test(u) && !good ? 400 : 200 }); };
let r = await worker.fetch(new Request('https://b.example/register'), env); ok(r.status === 200 && calls.some((c) => c[0] === 'PATCH' && /applications\/@me$/.test(c[1]) && Object.keys(c[2]).join() === 'description'), 'register sends the description and nothing else about the bot');
good = false; r = await worker.fetch(new Request('https://b.example/register'), env); ok(r.status === 200 && /not.*description|description.*not/i.test(await r.text()), 'a refused description does not stop the commands');
console.log(fails ? fails + ' FAILED' : 'All passed'); process.exit(fails ? 1 : 0);
