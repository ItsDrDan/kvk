/* What must never be lost, counted wrong or done twice: which reminders went out, how many corrections came in, and who wants private reminders.
   It is kept in a Durable Object (a second Chat object that never connects to Discord), not in KV: KV allows 1,000 writes a day for the whole bot
   and can show an old value for a minute. The object answers one request at a time and sleeps in between, so it costs next to nothing.
   Keys: "m:<key>" a mark, "h:<key>" a counter, "p:<server>:<user>" a person: { e: event ids, b: minutes before, l: language, d: their private channel,
   x: 1 when Discord refused a message, s: { event: [start, tries, 1 when sent] }, c: the last check of what they can see }. */
const MIN = 60000, DAY = 86400000, KEEP = 3 * DAY;
export async function book(st, op, b) {
  const who = b.user && 'p:' + b.gid + ':' + b.user, people = async (gid) => [...(await st.list({ prefix: 'p:' + (gid ? gid + ':' : '') }))];
  // Marks. take: true for one caller only; after fail it can be taken again, a few times at most.
  if (op === 'take') { const k = 'm:' + b.key, x = await st.get(k), n = (x && x.n) || 0; if (x && (x.done || n >= 6)) return false; await st.put(k, { n: n + 1, done: 1, end: b.now + KEEP }); return true; }
  if (op === 'fail') { const k = 'm:' + b.key, x = await st.get(k); if (x) await st.put(k, { ...x, done: 0 }); return true; }
  if (op === 'has') { const x = await st.get('m:' + b.key); return !!(x && x.done); }
  // Counters: [key, most, how long it counts]. Counts only when all of them still have room.
  if (op === 'hit') {
    const now = await Promise.all(b.of.map(async ([k, , ms]) => { const x = await st.get('h:' + k); return x && x.end > b.now ? x : { n: 0, end: b.now + ms }; }));
    if (now.some((x, i) => x.n >= b.of[i][1])) return false;
    for (let i = 0; i < now.length; i++) await st.put('h:' + b.of[i][0], { n: now[i].n + 1, end: now[i].end }); return true;
  }
  if (op === 'tidy') { for (const p of ['m:', 'h:']) for (const [k, x] of await st.list({ prefix: p })) if (x.end < b.now) await st.delete(k); return true; }
  // People
  if (op === 'get') { const me = (await st.get(who)) || null; return { me, full: !me && (await people(b.gid)).length >= b.most }; }
  if (op === 'set') { const old = await st.get(who); await st.put(who, { ...b.me, s: (old && old.s) || {}, c: b.c }); return true; }
  if (op === 'del') { await st.delete(who); return true; }
  if (op === 'refused') { const me = await st.get(who); if (me) await st.put(who, { ...me, x: 1 }); return true; }
  if (op === 'again') { const me = await st.get(who); if (me) { b.ids.forEach((id) => { if (me.s[id]) me.s[id][2] = 0; }); await st.put(who, me); } return true; }   // did not arrive: may be sent once more
  // Everyone whose time has come, the soonest start first, already marked as sent.
  if (op === 'due') {
    const out = [];
    for (const [k, me] of await people(b.gid)) {
      if (me.x || !me.d) continue; const s = me.s || {};
      const ev = b.events.filter((e) => me.e.includes(e.id) && e.at > b.now && e.at - me.b * MIN <= b.now && !(s[e.id] && s[e.id][0] === e.at && (s[e.id][2] || s[e.id][1] >= 3)));
      if (ev.length) out.push({ k, me, ev, first: Math.min(...ev.map((e) => e.at)) });
    }
    const now = out.sort((a, z) => a.first - z.first).slice(0, b.max);
    for (const { k, me, ev } of now) {
      const s = {}; for (const [id, v] of Object.entries(me.s || {})) if (v[0] > b.now) s[id] = v;
      ev.forEach((e) => { const v = s[e.id]; s[e.id] = [e.at, v && v[0] === e.at ? v[1] + 1 : 1, 1]; }); await st.put(k, { ...me, s });
    }
    return now.map(({ k, me, ev }) => ({ user: k.split(':')[2], me: { l: me.l, d: me.d }, ids: ev.map((e) => e.id) }));
  }
  if (op === 'check') { const some = (await people()).filter(([, me]) => me.c !== b.c).slice(0, b.max); for (const [k, me] of some) await st.put(k, { ...me, c: b.c }); return some.map(([k, me]) => ({ gid: k.split(':')[1], user: k.split(':')[2], me })); }
  return null;
}
// Without the object (tests, or a copy of the bot that has none) the same rules run on KV.
const onKV = (KV) => ({ get: async (k) => (await KV.get(k, 'json')) || undefined, put: (k, v) => KV.put(k, JSON.stringify(v), { expirationTtl: 400 * 86400 }), delete: (k) => KV.delete(k),
  list: async ({ prefix }) => new Map(await Promise.all((await KV.list({ prefix, limit: 1000 })).keys.map(async (k) => [k.name, (await KV.get(k.name, 'json')) || {}]))) });
export async function ask(env, op, b) {
  if (!env.CHAT) return book(onKV(env.KV), op, b);
  const r = await env.CHAT.get(env.CHAT.idFromName('book')).fetch('https://chat/book/' + op, { method: 'POST', body: JSON.stringify(b) }); if (!r.ok) throw new Error('book said ' + r.status); return r.json();
}
// The marks were in KV until 2026-12-29, under the same names: a reminder that went out just before the change is not sent twice.
export const once = async (env, key, now) => !(await env.KV.get(key)) && ask(env, 'take', { key, now });
export const failed = (env, key) => ask(env, 'fail', { key });

// One timer run may make 50 requests to other sites. Every job counts its own here, and what can wait stops when they run low.
export const newRun = (left) => ({ left: left == null ? 44 : left, seen: new Map() });
