/* /guide: finds a guide on the website and shows its short answer, in the reader's language. Also picks the guide that belongs to an event reminder.
   The titles and short answers are in guidesdata.js, which the website writes (k174/tools/bot-guides.js). */
import { GUIDES } from './guidesdata.js';
import { findLang } from './translate.js';
export const GUIDE_COMMANDS = [{ name: 'guide', description: 'Find a Kingshot guide and its short answer', options: [
  { type: 3, name: 'topic', description: 'Start typing, for example viking or drill camp', required: false, autocomplete: true, max_length: 60 },
  { type: 5, name: 'show', description: 'True lets everyone in the channel see it (default: only you)', required: false }] }];

// Discord's language code → the website's. Languages the website does not have get English.
const SITE = { 'es-419': 'es', fr: 'fr', it: 'it', ko: 'ko', ja: 'ja', 'zh-CN': 'zh-cn', 'zh-TW': 'zh-tw', ru: 'ru', tr: 'tr', ar: 'ar', id: 'id' };
const url = (site, slug, l) => site + (l === 'en' ? '' : l + '/') + 'guides/' + slug + '/';
const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '').trim();

// Words people use that are not in the titles. The first line that fits wins, so the narrow ones come first.
const WORDS = [
  [/viking/, 'viking-vengeance'], [/swordland|sword ?land|summit league/, 'swordland'], [/tri.?alliance|\btac\b/, 'tri-alliance-clash'],
  [/prep/, 'kvk-prep'], [/castle|turret|kvk (battle|fight|war)/, 'castle-battle'], [/strongest gov|\bsg\b|\bhog\b|hall of gov/, 'strongest-governor'],
  [/tyrant|flamedra/, 'flamedragon-tyrant'], [/hall of heroes|mark of valor/, 'hall-of-heroes'], [/brawl/, 'alliance-brawl'], [/transfer|migrat/, 'kingdom-transfer'], [/roulette/, 'hero-roulette'], [/fishing/, 'fishing-tournament'], [/eternity/, 'eternitys-reach'], [/divination/, 'mystic-divination'], [/oasis/, 'oasis-island'], [/drill/, 'drill-camp']];
const MORE = [[/\bfarms?\b|\balts?\b|gather|second account/, 'farm-accounts'], [/dolphin|whale|spend|\brole\b/, 'your-role'], [/rally|rallies|joiner|chenko|amane/, 'rallies'], [/kvk/, 'kvk-prep'], [/island|fountain/, 'oasis-island'], [/temple|tides/, 'tri-alliance-clash'], [/sanctum|swordshrine/, 'swordland'], [/isnor|copper/, 'eternitys-reach'], [/build|construction|double time/, 'building'], [/infusion|star/, 'infusion-or-star'], [/tempered|truegold/, 'truegold'], [/charm|gear/, 'what-first'], [/deal|pack|buy|shop|store/, 'what-to-buy'], [/point/, 'best-points'], [/\bking\b|minister|noble advisor|marshal|position|jail/, 'king'], [/save|waste/, 'do-not-waste'], [/free|f2p|budget/, 'small-budget'], [/new|start|begin/, 'first-steps'], [/bot|translate|command/, 'discord-bot']];

// Somebody's language on the website: the one they picked with /language, or else their Discord app's.
export const siteLang = async (env, user, locale) => SITE[findLang(await env.KV.get('lang:' + user)) || findLang(locale)] || 'en';

// The button for a reminder: [label, address], or null when we have nothing for that event. With a language: the guide's own title, in that language.
export function eventGuide(name, site, l) {
  if (!site) return null; const t = fold(name), hit = WORDS.find((w) => w[0].test(t));
  if (hit) return l ? [title(hit[1], l), url(site, hit[1], l)] : ['Guide', url(site, hit[1], 'en')];
  site += l && l !== 'en' ? l + '/' : '';
  if (/\bbear\b/.test(t)) return [l ? 'Bear Hunt' : 'Bear Hunt calculator', site + 'bear-hunt/'];
  return /mystic trial/.test(t) ? [l ? 'Mystic Trial' : 'Mystic Trial simulator', site + 'mystic-trial/'] : null;
}
export const linkButton = ([label, to]) => ({ type: 2, style: 5, label: label.slice(0, 80), emoji: { name: '📖' }, url: to });

const title = (slug, l) => GUIDES[slug][l][0];
export function findGuides(text, l) {
  const q = fold(text), all = Object.keys(GUIDES); if (!q) return all;
  if (GUIDES[q]) return [q];
  const direct = all.filter((s) => [title(s, l), title(s, 'en'), s.replace(/-/g, ' ')].some((t) => fold(t).includes(q))), word = WORDS.concat(MORE).find((w) => w[0].test(q));
  return [...new Set((word ? [word[1]] : []).concat(direct))];
}
export async function handleGuide(env, it) {
  const o = {}; ((it.data && it.data.options) || []).forEach((x) => { o[x.name] = x.value; });
  const site = String(env.PLANNER_URL || 'https://kingdom174.com/').replace(/\/?$/, '/'), user = ((it.member && it.member.user) || it.user || {}).id;
  // Everyone reads a shown answer, so that one stays in English.
  const l = o.show ? 'en' : await siteLang(env, user, it.locale);
  const hits = findGuides(o.topic, l);
  if (it.type === 4) return { type: 8, data: { choices: hits.slice(0, 25).map((s) => ({ name: title(s, l).slice(0, 100), value: s })) } };
  const send = (data) => ({ type: 4, data: Object.assign({ flags: o.show ? 0 : 64, allowed_mentions: { parse: [] } }, data) });
  if (!hits.length) return { type: 4, data: { content: 'I have no guide about that yet. All our guides: <' + site + (l === 'en' ? '' : l + '/') + 'guides/>', flags: 64, allowed_mentions: { parse: [] } } };
  if (!o.topic) return send({ embeds: [{ title: '📖 ' + hits.length + ' guides', description: hits.map((s) => '• [' + title(s, l) + '](' + url(site, s, l) + ')').join('\n').slice(0, 4096), color: 0x14493c }] });
  const s = hits[0], [name, ...lines] = GUIDES[s][l];
  return send({ content: '📖 **' + name + '**\n' + lines.map((t) => '• ' + t).join('\n'), components: [{ type: 1, components: [linkButton([name, url(site, s, l)])].concat(hits.slice(1, 4).map((x) => ({ type: 2, style: 5, label: title(x, l).slice(0, 80), url: url(site, x, l) }))) }] });
}
