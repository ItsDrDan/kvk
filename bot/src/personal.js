/* /remind: each person picks events and how long before the start, and the bot sends them a private message, in their language.
   Who wants what, and what was sent, is kept in book.js. A message goes out when its time has come and the event has not started yet, so it also comes
   when somebody picks an event late or an officer moves it closer. The free plan allows 50 requests per run, so 20 people a minute at most, the soonest start first. */
import { nextStart, loadAll } from './events.js';
import { eventGuide, linkButton, siteLang } from './guides.js';
import { WORDS } from './personalwords.js';
import { ask, newRun } from './book.js';
const MIN = 60000, API = 'https://discord.com/api/v10', PART = 20, CHECK = 6 * 60 * MIN;
export const LEADS = [5, 10, 15, 30, 60, 180, 1440], MOST = 200;
const ADMIN = 8n, VIEW = 0x400n;
export const REMIND_COMMANDS = [{ name: 'remind', description: 'Get a private message before the events you pick', contexts: [0] }];

const ts = (ms, f) => '<t:' + Math.floor(ms / 1000) + ':' + f + '>';
const fill = (t, x) => t.replace(/\{(\w)\}/g, (_, k) => x[k]);
const call = (env, path, body) => fetch(API + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bot ' + env.DISCORD_TOKEN, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
const coming = (list, now) => (list || []).map((e) => ({ e, at: nextStart(e, now) })).filter((x) => x.at).sort((a, b) => a.at - b.at);
const save = (env, gid, user, me, now) => ask(env, 'set', { gid, user, me, c: Math.floor(now / CHECK) }), forget = (env, gid, user) => ask(env, 'del', { gid, user });

// ---------- which channels a person can see, so a private channel's events stay private ----------
// true, false, or null when Discord did not say
async function sees(env, gid, user, roles, channels, run) {
  run = run || newRun();
  const read = (path) => { if (!run.seen.has(path)) { if (run.left < 1) return null; run.left--; run.seen.set(path, call(env, path).then((r) => (r.ok ? r.json() : null))); } return run.seen.get(path); };   // each server and channel is read once per run
  const out = {}; channels.forEach((c) => { out[c] = null; });
  try {
    const guild = await read('/guilds/' + gid); if (!guild) return out; const mine = new Set([gid, ...(roles || [])]);
    const base = (guild.roles || []).filter((r) => mine.has(r.id)).reduce((p, r) => p | BigInt(r.permissions), 0n);
    if (guild.owner_id === user || base & ADMIN) { channels.forEach((c) => { out[c] = true; }); return out; }
    await Promise.all(channels.map(async (c) => {
      const ch = await read('/channels/' + c); if (!ch) return;
      if (ch.type >= 10 && ch.type <= 12) return;   // threads have no permissions of their own
      const o = ch.permission_overwrites || [], one = (list) => { let deny = 0n, allow = 0n; list.forEach((x) => { deny |= BigInt(x.deny); allow |= BigInt(x.allow); }); p = (p & ~deny) | allow; };
      let p = base; one(o.filter((x) => x.id === gid)); one(o.filter((x) => x.type === 0 && x.id !== gid && mine.has(x.id))); one(o.filter((x) => x.type === 1 && x.id === user));
      out[c] = !!(p & VIEW);
    }));
  } catch (e) { console.log('remind: ' + (e && e.message || e)); }
  return out;
}

// ---------- the panel ----------
// The panel itself carries what is picked and the private channel, so two quick changes cannot mix.
function panel(w, shown, picked, lead, dm, now, note, sent) {
  const on = shown.filter((x) => picked.includes(x.e.id)), first = on.map((x) => { const s = sent && sent[x.e.id], at = s && s[0] === x.at ? nextStart(x.e, x.at) : x.at; return at && { n: x.e.name, at }; }).filter(Boolean).sort((a, b) => a.at - b.at)[0];
  return { content: '🔔 **' + w.title + '**\n' + w.intro + '\n\n' + (note || (first ? fill(w.next, { t: ts(Math.max(now, first.at - lead * MIN), 'f'), n: first.n }) : on.length ? on.map((x) => fill(w.starts, { n: x.e.name, t: ts(x.at, 'f'), r: ts(x.at, 'R') })).join('\n').slice(0, 1200) : w.none)),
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
  if (off) { await forget(env, off[1], user); return { type: 4, data: { content: '🔕 ' + w.stopped } }; }   // the button under a private message, which stays as it is
  const gid = it.guild_id; if (!gid) return tell(w.empty);
  if (id === 'me:stop') { await forget(env, gid, user); return tell('🔕 ' + w.stopped, 7); }
  const all = coming((await loadAll(env))[gid], now), { me: had, full } = await ask(env, 'get', { gid, user, most: MOST });
  const step = /^me:(pick|when):(\d+)$/.exec(id);

  if (!step) {   // /remind, or the button after a 🔔
    const here = String(it.channel_id), others = [...new Set(all.map((x) => x.e.channel))].filter((c) => c !== here), can = others.length ? await sees(env, gid, user, it.member.roles, others) : {};
    const shown = all.filter((x) => x.e.channel === here || can[x.e.channel]); if (!shown.length) return tell(w.empty);
    let d = (had && had.d) || '0'; if (had && had.x) d = (await hello(env, user, w)) || '0';   // they closed private messages before: try again
    if (had && d !== '0' && (had.x || had.l !== l)) await save(env, gid, user, { e: had.e, b: had.b, l, d }, now);
    const p = panel(w, shown, (had && had.e) || [], (had && had.b) || 30, d, now, had && d === '0' ? '⚠️ ' + w.closed : '', had && had.s);
    p.flags = 64; return { type: 4, data: p };
  }

  const rows = (it.message && it.message.components) || [], menu = (n) => (((rows[n] || {}).components || [])[0] || {}).options || [];
  const ids = menu(0).map((o) => o.value), set = (n) => menu(n).filter((o) => o.default).map((o) => o.value), values = (it.data.values || []).map(String);
  const shown = all.filter((x) => ids.includes(x.e.id)); if (!shown.length) return tell(w.empty, 7);
  const picked = (step[1] === 'pick' ? values : set(0)).filter((v) => shown.some((x) => x.e.id === v)), lead = Number(step[1] === 'when' ? values[0] : set(1)[0]);
  const b = LEADS.includes(lead) ? lead : 30, unseen = ((had && had.e) || []).filter((v) => !ids.includes(v) && all.some((x) => x.e.id === v)), e = picked.concat(unseen);
  let d = step[2]; const show = () => ({ type: 7, data: panel(w, shown, picked, b, d, now, '', had && had.s) });
  if (!e.length) { await forget(env, gid, user); return show(); }
  if (full) return tell(w.full, 7);
  if (d === '0') {
    const got = await hello(env, user, w); if (got == null) throw new Error('Discord did not answer');
    if (!got) return tell('⚠️ ' + w.closed, 7);
    d = got;
  }
  await save(env, gid, user, { e, b, l, d }, now);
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
// true: arrived. false: they closed private messages, so stop trying and say so the next time they open /remind. null: something else, so try again later.
async function deliver(env, me, body, run) {
  for (let i = 0; i < 2 && run.left > 0; i++) {
    run.left--; const r = await call(env, '/channels/' + me.d + '/messages', body); if (r.ok) return true;
    if (r.status === 403 || r.status === 404) return false;
    let s = 1; if (r.status === 429) try { s = Number((await r.json()).retry_after) || 1; } catch (e) { /* one second */ }
    if (i || s > 10) return null; await wait(s * 1000);
  }
  return null;
}
export async function runPersonal(env, now, run) {
  run = run || newRun(); const all = await loadAll(env), minute = Math.floor(now / MIN); let sent = 0;
  for (const gid of Object.keys(all)) {
    const next = coming(all[gid], now).filter((x) => x.at - now <= Math.max(...LEADS) * MIN), max = Math.min(PART, run.left - 6); if (!next.length || max < 1) continue;
    // Asks in the ten minutes after a reminder time, and every five minutes for whoever picked late. Not every minute: the object that knows should sleep.
    if (minute % 5 && !next.some((x) => LEADS.some((b) => { const late = minute - Math.floor(x.at / MIN) + b; return late >= 0 && late < 10; }))) continue;
    try {
      const some = await ask(env, 'due', { gid, now, max, events: next.map((x) => ({ id: x.e.id, at: x.at })) });
      for (let i = 0; i < some.length; i += 5) await Promise.all(some.slice(i, i + 5).map(async (p) => {
        let ok; try { ok = await deliver(env, p.me, privateMessage(gid, p.me, next.filter((x) => p.ids.includes(x.e.id)), env.PLANNER_URL), run); } catch (e) { return; }   // no answer: it may have arrived, so do not send it twice
        if (ok) sent++; else await ask(env, ok === false ? 'refused' : 'again', { gid, user: p.user, ids: p.ids });
      }));
    } catch (e) { console.log('remind: ' + (e && e.message || e)); }
  }
  return sent;
}

// Four times a day, a few people a minute: forgets people who left the server, and events that are gone or in a channel they can no longer see.
export async function checkPersonal(env, now, run) {
  run = run || newRun(); if (Math.floor(now / MIN) % 5 !== 2 || run.left < 20) return; const all = await loadAll(env);
  await ask(env, 'tidy', { now });
  for (const { gid, user, me } of await ask(env, 'check', { c: Math.floor(now / CHECK), max: 10 })) try {
    const mine = coming(all[gid], now).filter((x) => me.e.includes(x.e.id)); if (run.left < 1) break;
    run.left--; const r = await call(env, '/guilds/' + gid + '/members/' + user);
    if (r.status === 404) { await forget(env, gid, user); continue; } if (!r.ok) continue;
    const can = mine.length ? await sees(env, gid, user, (await r.json()).roles, [...new Set(mine.map((x) => x.e.channel))], run) : {}, e = mine.filter((x) => can[x.e.channel] !== false).map((x) => x.e.id);
    if (!e.length) await forget(env, gid, user); else if (e.length !== me.e.length) await save(env, gid, user, { e, b: me.b, l: me.l, d: me.d, ...(me.x ? { x: 1 } : {}) }, now);
  } catch (e) { console.log('remind check: ' + (e && e.message || e)); }
}
