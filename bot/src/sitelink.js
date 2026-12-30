/* A button under each calculator answer that opens the same calculator on the Kingdom 174 website, with the numbers from the form filled in.
   calc.js is shared with the website word for word, so this lives in its own file: withSite() adds the button to an answer that calc.js made.
   Link formats: "#g=" governor gear, "#c=" pages with cards, "#v=" pages with one form (see gearpage.js, cardpage.js and app.js in the website's repo). */
import { PETS, PET_KIND } from './calcdata.js';

const SLUG = { gear: 'governor-gear', charms: 'charms', pets: 'pets', herogear: 'hero-gear', shards: 'hero-shards', widgets: 'widgets', truegold: 'truegold', masters: 'master-emblems', troops: 'troops', vip: 'vip' };
const list = (n, f) => Array.from({ length: n }, (_, k) => f(k)), pct = (x) => (x == null ? '' : x);
// Every card of the page is named, so the page's own example cards are switched off.
const cards = (speed, a) => '#c=' + speed + '~' + a.map((x) => x.join('.')).join('_');
const HASH = {
  gear: ([tier, stars, inf, open]) => { const now = tier * 4 + stars; return '#g=' + list(6, () => [now, inf, Math.min(now + 1, 37), inf, 1].join('.')).join('_') + ([0, 50, 60, 70, 80].includes(open) ? '&i=' + open : ''); },
  // Charms that are not in the plan get the same level twice, so they cost nothing. The page has no goal of 0, so those say 1.
  charms: ([a, b, n]) => cards('', list(6, (k) => [k, k * 3 < n ? 1 : 0].concat(...list(3, (l) => (k * 3 + l < n ? [a, b] : [a || 1, a || 1]))))),
  pets: ([p, a, done, goal]) => cards('', PETS.map(([, kind], k) => (k === p ? [k, 1, a, done, goal == null ? PET_KIND[kind].max : goal] : [k, 0]))),
  herogear: ([a, b, m, w, n]) => cards('', list(12, (k) => [k, k < n ? 1 : 0, a, b, m, w])),
  shards: (v) => cards('', [[0, 1].concat(v)]), widgets: (v) => cards('', [[0, 1].concat(v)]),
  truegold: ([b, tg, k, goal, speed]) => cards(pct(speed), list(8, (c) => (c === b ? [c, 1, tg, k, goal] : [c, 0]))),
  troops: ([f, t, n, speed]) => cards(pct(speed), list(3, (c) => (c ? [c, 0] : [c, 1, f, t, n]))),
  vip: (v) => '#v=' + v.map(pct).join('.'), masters: (v) => '#v=' + v.map(pct).join('.')
};
export const siteLink = (site, id, v) => site.replace(/\/$/, '') + '/' + SLUG[id] + '/' + HASH[id](v);

const values = (s) => String(s || '').split('.').map((x) => (/^[0-9a-z]{1,7}$/.test(x) ? parseInt(x, 36) : null));
// it: what the player did. answer: what calc.js replies. The calculator and its numbers are in the "Show everyone" button of a private answer, or in that button when it was just pressed.
export function withSite(it, answer, site) {
  const d = answer && answer.data, rows = d && d.components; if (!site || !rows || !rows.length || rows[0].type !== 1) return answer;
  const ids = rows.flatMap((r) => r.components.map((b) => String(b.custom_id || ''))), pressed = String((it.data || {}).custom_id || '');
  const add = (label, url) => { const last = rows[rows.length - 1], b = { type: 2, style: 5, label, emoji: { name: '🌐' }, url }; if (last.components.length < 5) last.components.push(b); else rows.push({ type: 1, components: [b] }); return answer; };
  if (ids.length > 1 && ids.every((x) => x.startsWith('c:open:'))) return add('Website: all tools', site);           // the menu
  const show = /^c:show:/, from = ids.find((x) => show.test(x)) || (show.test(pressed) && ids.length === 1 && ids[0].startsWith('c:open:') ? pressed : ''); if (!from) return answer;
  const [, , id, v] = from.split(':'); if (!Object.prototype.hasOwnProperty.call(HASH, id)) return answer;
  const url = siteLink(site, id, values(v)); return url.length > 512 ? answer : add('Open on the website', url);      // 512: Discord's limit for a link button
}
