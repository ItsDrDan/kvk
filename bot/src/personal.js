/* /remind: each person picks events and how long before the start, and the bot sends them a private message, in their language.
   One KV key per person and server, "me:<server>:<user>", with everything in the key's metadata: { e: event ids, b: minutes before, l: language, d: their private
   channel, x: 1 when Discord refused a message }. So one list call a minute, and only in a minute when something is due, tells the timer all it needs.
   "pm:<server>:<minute>:<part>" marks a part as sent, before sending: a message can be missed, but never comes twice.
   The free plan allows 50 requests to Discord per run, so people are sent to in parts of 20, one part a minute, and a server can have 100 people. */
import { nextStart, loadAll } from './events.js';
import { eventGuide, linkButton, siteLang } from './guides.js';
import { WORDS } from './personalwords.js';
const MIN = 60000, API = 'https://discord.com/api/v10', PART = 20, PARTS = 5, TRIES = 3, KEEP = 400 * 86400;
export const LEADS = [5, 10, 15, 30, 60, 180, 1440], MOST = PART * PARTS;
const ADMIN = 8n, VIEW = 0x400n;
export const REMIND_COMMANDS = [{ name: 'remind', description: 'Get a private message before the events you pick', contexts: [0] }];

const ts = (ms, f) => '<t:' + Math.floor(ms / 1000) + ':' + f + '>', keyOf = (gid, user) => 'me:' + gid + ':' + user;
const fill = (t, x) => t.replace(/\{(\w)\}/g, (_, k) => x[k]);
const call = (env, path, body) => fetch(API + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bot ' + env.DISCORD_TOKEN, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
const coming = (list, now) => (list || []).map((e) => ({ e, at: nextStart(e, now) })).filter((x) => x.at).sort((a, b) => a.at - b.at);
const save = (env, gid, user, me) => env.KV.put(keyOf(gid, user), '1', { metadata: me, expirationTtl: KEEP });

// ---------- which channels a person can see, so a private channel's events stay private ----------
// true, false, or null when Discord did not say
async function sees(env, gid, user, roles, channels) {
  const out = {}; channels.forEach((c) => { out[c] = null; });
  try {
    const g = await call(env, '/guilds/' + gid); if (!g.ok) return out;
    const guild = await g.json(), mine = new Set([gid, ...(roles || [])]);
    const base = (guild.roles || []).filter((r) => mine.has(r.id)).reduce((p, r) => p | BigInt(r.permissions), 0n);
    if (guild.owner_id === user || base & ADMIN) { channels.forEach((c) => { out[c] = true; }); return out; }
    await Promise.all(channels.map(async (c) => {
      const r = await call(env, '/channels/' + c); if (!r.ok) return;
      const ch = await r.json(); if (ch.type >= 10 && ch.type <= 12) return;   // threads have no permissions of their own
      const o = ch.permission_overwrites || [], one = (list) => { let deny = 0n, allow = 0n; list.forEach((x) => { deny |= BigInt(x.deny); allow |= BigInt(x.allow); }); p = (p & ~deny) | allow; };
      let p = base; one(o.filter((x) => x.id === gid)); one(o.filter((x) => x.type === 0 && x.id !== gid && mine.has(x.id))); one(o.filter((x) => x.type === 1 && x.id === user));
      out[c] = !!(p & VIEW);
    }));
  } catch (e) { console.log('remind: ' + (e && e.message || e)); }
  return out;
}

// ---------- the panel ----------
// The panel itself carries what is picked and the private channel, because KV can show an old value for a minute after a change.
function panel(w, shown, picked, lead, dm, now, note) {
  const on = shown.filter((x) => picked.includes(x.e.id)), first = on.map((x) => { let at = x.at; while (at && at - lead * MIN <= now) at = nextStart(x.e, at); return at && { n: x.e.name, at }; }).filter(Boolean).sort((a, b) => a.at - b.at)[0];
  return { content: '🔔 **' + w.title + '**\n' + w.intro + '\n\n' + (note || (first ? fill(w.next, { t: ts(first.at - lead * MIN, 'f'), n: first.n }) : on.length ? on.map((x) => fill(w.starts, { n: x.e.name, t: ts(x.at, 'f'), r: ts(x.at, 'R') })).join('\n').slice(0, 1200) : w.none)),
    allowed_mentions: { parse: [] }, components: [
      { type: 1, components: [{ type: 3, custom_id: 'me:pick:' + dm, placeholder: w.events, min_values: 0, max_values: shown.length, options: shown.map((x) => ({ label: x.e.name.slice(0, 100), value: x.e.id, description: new Date(x.at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC', default: picked.includes(x.e.id) })) }] },
      { type: 1, components: [{ type: 3, custom_id: 'me:when:' + dm, min_values: 1, max_values: 1, options: LEADS.map((n, i) => ({ label: w.when[i], value: String(n), default: n === lead })) }] },
      ...(on.length ? [{ type: 1, components: [{ type: 2, style: 2, label: w.stop, custom_id: 'me:stop' }] }] : [])] };
}
const tell = (content, type) => ({ type: type || 4, data: { content, flags: 64, components: [], allowed_mentions: { parse: [] } } });

// Opens the private channel and says hello there. Returns its id, '' when Discord refuses, or null when something else went wrong.
async function hello(env, user, w) {
  try {
    const r = await call(env, '/users/@me/channels', { recipient_id: user }); if (!r.ok) return r.status === 403 ? '' : null;
    const id = String((await r.json()).id), m = await call(env, '/channels/' + id + '/messages', { content: '🔔 ' + w.hello });
    return m.ok ? id : m.status === 403 ? '' : null;
  } catch (e) { return null; }
}

export async function handleRemind(env, it, now) {
  now = now || Date.now();
  const id = String((it.data && it.data.custom_id) || ''), user = ((it.member && it.member.user) || it.user || {}).id; if (!user) return null;
  const off = /^me:off:(\d+)$/.exec(id), l = await siteLang(env, user, it.locale), w = WORDS[l];
  if (off) { await env.KV.delete(keyOf(off[1], user)); return { type: 4, data: { content: '🔕 ' + w.stopped } }; }   // the button under a private message, which stays as it is
  const gid = it.guild_id; if (!gid) return tell(w.empty);
  if (id === 'me:stop') { await env.KV.delete(keyOf(gid, user)); return tell('🔕 ' + w.stopped, 7); }
  const all = coming((await loadAll(env))[gid], now), had = (await env.KV.getWithMetadata(keyOf(gid, user))).metadata;
  const step = /^me:(pick|when):(\d+)$/.exec(id);

  if (!step) {   // /remind, or the button after a 🔔
    const here = String(it.channel_id), others = [...new Set(all.map((x) => x.e.channel))].filter((c) => c !== here), can = others.length ? await sees(env, gid, user, it.member.roles, others) : {};
    const shown = all.filter((x) => x.e.channel === here || can[x.e.channel]); if (!shown.length) return tell(w.empty);
    let d = (had && had.d) || '0'; if (had && had.x) d = (await hello(env, user, w)) || '0';   // they closed private messages before: try again
    if (had && d !== '0' && (had.x || had.l !== l)) await save(env, gid, user, { e: had.e, b: had.b, l, d });
    const p = panel(w, shown, (had && had.e) || [], (had && had.b) || 30, d, now, had && d === '0' ? '⚠️ ' + w.closed : '');
    p.flags = 64; return { type: 4, data: p };
  }

  const rows = (it.message && it.message.components) || [], menu = (n) => (((rows[n] || {}).components || [])[0] || {}).options || [];
  const ids = menu(0).map((o) => o.value), set = (n) => menu(n).filter((o) => o.default).map((o) => o.value), values = (it.data.values || []).map(String);
  const shown = all.filter((x) => ids.includes(x.e.id)); if (!shown.length) return tell(w.empty, 7);
  const picked = (step[1] === 'pick' ? values : set(0)).filter((v) => shown.some((x) => x.e.id === v)), lead = Number(step[1] === 'when' ? values[0] : set(1)[0]);
  const b = LEADS.includes(lead) ? lead : 30, unseen = ((had && had.e) || []).filter((v) => !ids.includes(v) && all.some((x) => x.e.id === v)), e = picked.concat(unseen);
  let d = step[2]; const show = (note) => ({ type: 7, data: panel(w, shown, picked, b, d, now, note) });
  if (!e.length) { if (had) await env.KV.delete(keyOf(gid, user)); return show(); }
  if (d === '0') {
    if (!had && (await env.KV.list({ prefix: keyOf(gid, ''), limit: MOST })).keys.length >= MOST) return tell(w.full, 7);
    const got = await hello(env, user, w); if (got == null) throw new Error('Discord did not answer');
    if (!got) return tell('⚠️ ' + w.closed, 7);
    d = got;
  }
  await save(env, gid, user, { e, b, l, d });
  return show();
}

// ---------- the timer ----------
export function privateMessage(gid, me, due, site) {
  const w = WORDS[me.l] || WORDS.en, line = (x, note) => '⏰ ' + fill(w.starts, { n: x.e.name, t: ts(x.at, 'f'), r: ts(x.at, 'R') }) + (note && x.e.note ? '\n' + x.e.note : '');
  let content = due.map((x) => line(x, 1)).join('\n'); if (content.length > 2000) content = due.map((x) => line(x)).join('\n').slice(0, 2000);
  const seen = new Set(), links = due.map((x) => eventGuide(x.e.name, site, me.l || 'en')).filter((g) => g && !seen.has(g[1]) && seen.add(g[1])).slice(0, 4).map(linkButton);
  return { content, allowed_mentions: { parse: [] }, components: [{ type: 1, components: links.concat({ type: 2, style: 2, emoji: { name: '🔕' }, label: w.stop, custom_id: 'me:off:' + gid }) }] };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function deliver(env, gid, user, me, body) {
  for (let i = 0; i < 2; i++) {
    const r = await call(env, '/channels/' + me.d + '/messages', body); if (r.ok) return true;
    if (r.status === 403 || r.status === 404) {   // they closed private messages: stop trying, and say so the next time they open /remind
      const k = keyOf(gid, user), x = (await env.KV.getWithMetadata(k)).metadata; if (x) await save(env, gid, user, { ...x, x: 1 }); return false;
    }
    if (i || (r.status !== 429 && r.status < 500)) return false;
    let s = 1; if (r.status === 429) try { s = Number((await r.json()).retry_after) || 1; } catch (e) { /* one second */ }
    if (s > 10) return false; await wait(s * 1000);
  }
}
export async function runPersonal(env, now) {
  const all = await loadAll(env), minute = Math.floor(now / MIN); let left = 30, sent = 0;
  for (const gid of Object.keys(all)) {
    const next = coming(all[gid], now); let people = null;
    // Part 0 goes out in the reminder's own minute, part 1 a minute later, and so on. Whatever was missed is tried again 5 and 10 minutes later.
    for (let late = 0; late < PARTS * TRIES; late++) {
      const at = minute - late, part = late % PARTS, due = next.flatMap((x) => LEADS.filter((b) => Math.floor(x.at / MIN) - b === at).map((b) => ({ ...x, b }))); if (!due.length) continue;
      const key = 'pm:' + gid + ':' + at + ':';
      try {
        if (part && !(Number(await env.KV.get(key + 'n')) > part * PART)) continue;
        if (await env.KV.get(key + part)) continue;
        if (!people) people = (await env.KV.list({ prefix: keyOf(gid, ''), limit: 1000 })).keys.map((k) => ({ user: k.name.slice(keyOf(gid, '').length), me: k.metadata || {} })).filter((p) => p.me.d && !p.me.x);
        const mine = people.map((p) => ({ ...p, due: due.filter((x) => x.b === p.me.b && (p.me.e || []).includes(x.e.id)) })).filter((p) => p.due.length), some = mine.slice(part * PART, (part + 1) * PART);
        if (!some.length || some.length > left) continue;
        if (!part && mine.length > PART) await env.KV.put(key + 'n', String(mine.length), { expirationTtl: 172800 });
        await env.KV.put(key + part, '1', { expirationTtl: 172800 }); left -= some.length;
        for (let i = 0; i < some.length; i += 5) sent += (await Promise.all(some.slice(i, i + 5).map((p) => deliver(env, gid, p.user, p.me, privateMessage(gid, p.me, p.due, env.PLANNER_URL)).catch(() => false)))).filter(Boolean).length;
      } catch (e) { console.log('remind: ' + (e && e.message || e)); }
    }
  }
  return sent;
}

// Once a day, five people a minute from 04:00 UTC: forgets people who left the server, and events that are gone or in a channel they can no longer see.
const SWEEP = 5, minuteOfDay = (now) => Math.floor(now / MIN) % 1440;
export const sweepDue = (now) => { const m = minuteOfDay(now) - 240; return m >= 0 && m < 60; };
export async function sweepPersonal(env, now) {
  const all = await loadAll(env), from = (minuteOfDay(now) - 240) * SWEEP;
  const keys = (await env.KV.list({ prefix: 'me:', limit: 1000 })).keys.slice(from, from + SWEEP);
  for (const k of keys) try {
    const [, gid, user] = k.name.split(':'), me = k.metadata || {}, list = coming(all[gid], now), mine = list.filter((x) => (me.e || []).includes(x.e.id));
    const r = await call(env, '/guilds/' + gid + '/members/' + user);
    if (r.status === 404) { await env.KV.delete(k.name); continue; } if (!r.ok) continue;
    const can = mine.length ? await sees(env, gid, user, (await r.json()).roles, [...new Set(mine.map((x) => x.e.channel))].slice(0, 5)) : {}, e = mine.filter((x) => can[x.e.channel] !== false).map((x) => x.e.id);
    if (!e.length) await env.KV.delete(k.name); else if (e.length !== (me.e || []).length) await save(env, gid, user, { ...me, e });
  } catch (e) { console.log('remind sweep: ' + (e && e.message || e)); }
}
