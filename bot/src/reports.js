/* Corrections from the website: the "Something wrong?" form under every guide posts here (POST /report), and the bot passes the text on.
   An officer picks the channel with /kingdom reports. Until then, or when Discord refuses, the text waits in KV for 60 days, and turning reports on delivers it.
   KV keys: "reports:<server>" { channel }, "rep:<time>-<random>" (a text that waits), "repn:<hour>:<sender>" and "repn:<day>" (how many came in; the sender is a scrambled code that changes every day, never an address). */
const HOUR = 3600000, DAY = 86400000, MAX = 600, EACH = 3, ALL = 40, KEEP = 60 * 86400;
const SITES = (env) => [new URL(env.SITE_URL).origin, env.SITE_ALSO].filter(Boolean);
// Shown in a code block, so links, pings and formatting in the text do nothing.
export const clean = (t) => String(t == null ? '' : t).replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/`/g, "'").replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX);
export const reportText = (r, site) => '✏️ **Correction from the website:** <' + String(site).replace(/\/$/, '') + r.page + '>\n```\n' + r.text + '\n```';
const post = (env, channel, content) => fetch('https://discord.com/api/v10/channels/' + channel + '/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bot ' + env.DISCORD_TOKEN }, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }) });
async function sender(env, request, now) {
  const from = (request.headers.get('CF-Connecting-IP') || '') + '|' + Math.floor(now / DAY) + '|' + (env.DISCORD_TOKEN || '');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(from)))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function takeReport(env, request, now) {
  const from = request.headers.get('Origin'), known = SITES(env), head = { 'Access-Control-Allow-Origin': known.includes(from) ? from : known[0], 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST', Vary: 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
  const out = (ok, status) => new Response(JSON.stringify({ ok }), { status, headers: head });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
  if (!known.includes(from)) return out(false, 403);
  let b; try { const t = await request.text(); if (t.length > 8000) throw 0; b = JSON.parse(t); } catch (e) { return out(false, 400); }
  const r = { page: String((b && b.page) || ''), text: clean(b && b.text), at: now };
  if (!/^\/([a-z]{2}(-[a-z]{2})?\/)?guides\/[a-z0-9-]{1,40}\/$/.test(r.page) || r.text.length < 5) return out(false, 400);
  if (b.website) return out(true, 200);   // a box people cannot see: only a program fills it in
  try {
    const mine = 'repn:' + Math.floor(now / HOUR) + ':' + await sender(env, request, now), day = 'repn:' + Math.floor(now / DAY), [m, d] = (await Promise.all([env.KV.get(mine), env.KV.get(day)])).map(Number);
    if (m >= EACH || d >= ALL) return out(false, 429);
    await Promise.all([env.KV.put(mine, String(m + 1), { expirationTtl: 7200 }), env.KV.put(day, String(d + 1), { expirationTtl: 172800 })]);
    const to = await env.KV.get('reports:' + env.HOME_GUILD, 'json'); let sent = false;
    if (to) try { sent = (await post(env, to.channel, reportText(r, env.PLANNER_URL))).ok; } catch (e) { /* it waits below */ }
    if (!sent) await env.KV.put('rep:' + now + '-' + Math.random().toString(36).slice(2, 8), JSON.stringify(r), { expirationTtl: KEEP });
    return out(true, 200);
  } catch (e) { console.log('report: ' + (e && e.message || e)); return out(false, 502); }
}
// /kingdom reports on:   Returns the answer for the officer. Turning it on also posts what is waiting, five at a time so Discord does not time out.
export async function setReports(env, gid, channel, on) {
  if (!on) { await env.KV.delete('reports:' + gid); return '🔕 Corrections no longer post here. New ones wait for 60 days, until an officer turns this on again.'; }
  const waiting = (await env.KV.list({ prefix: 'rep:', limit: 6 })).keys.map((k) => k.name), first = waiting.slice(0, 5);
  let r; try { r = await post(env, channel, '✏️ Corrections that people send from the website will post here.'); } catch (e) { r = { ok: false }; }
  if (!r.ok) return 'I cannot post in this channel, so nothing changed. Let me view it and send messages, then try again.';
  await env.KV.put('reports:' + gid, JSON.stringify({ channel }));
  for (const k of first) { const x = await env.KV.get(k, 'json'); if (x && (await post(env, channel, reportText(x, env.PLANNER_URL))).ok) await env.KV.delete(k); }
  return '✅ Corrections from the website will post in this channel. `/kingdom reports on:False` turns it off.' + (waiting.length > 5 ? ' More are waiting: run this again to get them.' : '');
}
