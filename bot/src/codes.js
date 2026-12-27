/* Gift code announcements.
   The gift code redeemer (a separate scheduled task) adds a line to bot/codes.json on GitHub after it has redeemed a new code.
   The timer reads that file every 5 minutes and posts each new code once, in the reminder channel of servers linked to that kingdom.
   File: { "kingdom": "174", "codes": [{ "code": "SANTAHEARD", "date": "2026-12-27", "status": "redeemed" }] }
   The file is public: codes and dates only, never player IDs or names.
   KV key: "codes:<server id>" (codes already posted there). */
const EVERY = 5;                 // minutes
const MAX_AGE = 3 * 86400000;    // older lines are never posted, so a restored or edited file can't flood the channel
const REDEEM_URL = 'https://ks-giftcode.centurygame.com';

export const codesDue = (now) => new Date(now).getUTCMinutes() % EVERY === 0;

export function freshCodes(file, now) {
  const out = [];
  for (const c of (file && Array.isArray(file.codes) ? file.codes : [])) {
    if (!c || c.status !== 'redeemed' || !/^[A-Za-z0-9]{3,30}$/.test(String(c.code)) || !/^\d{4}-\d\d-\d\d$/.test(String(c.date))) continue;
    const age = now - Date.parse(c.date + 'T00:00:00Z');
    if (!(age > -86400000 && age < MAX_AGE) || out.includes(String(c.code))) continue;
    out.push(String(c.code));
  }
  return out.slice(0, 10);
}

export function codeMessage(kingdom, codes) {
  const many = codes.length > 1;
  return '🎁 New gift code' + (many ? 's' : '') + ': ' + codes.map((c) => '**' + c + '**').join(', ') +
    '\nRedeemed for the top 10 alliances in Kingdom ' + kingdom + '. Check your in-game mail!' +
    '\nNot in one of those? Redeem ' + (many ? 'them' : 'it') + ' here: <' + REDEEM_URL + '>';
}

export async function runCodes(env, guilds, now) {
  if (!env.CODES_URL) return [];
  const r = await fetch(env.CODES_URL);
  if (!r.ok) return [];
  let file; try { file = await r.json(); } catch (e) { return []; }
  const kingdom = String((file && file.kingdom) || ''), fresh = freshCodes(file, now), done = [];
  if (!/^\d{1,5}$/.test(kingdom) || !fresh.length) return [];
  for (const gid of Object.keys(guilds)) {
    const g = guilds[gid];
    if (g.k !== kingdom || !g.channel) continue;
    const key = 'codes:' + gid, before = (await env.KV.get(key, 'json')) || [];
    const codes = fresh.filter((c) => !before.includes(c));
    if (!codes.length) continue;
    // Noted before posting, so a slow run can't post twice. Taken back if Discord says no, so the next check tries again.
    await env.KV.put(key, JSON.stringify(before.concat(codes).slice(-200)));
    let ok = false;
    try {
      const p = await fetch('https://discord.com/api/v10/channels/' + g.channel + '/messages', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bot ' + env.DISCORD_TOKEN },
        body: JSON.stringify({ content: codeMessage(kingdom, codes), allowed_mentions: { parse: [] } }) });
      ok = p.ok;
      if (!ok) await env.KV.put(key, JSON.stringify(before));
    } catch (e) { /* no answer: it may have posted, so leave it noted rather than risk a second post */ }
    done.push({ guild: gid, codes: codes, ok: ok });
  }
  return done;
}
