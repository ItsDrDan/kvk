// Run: node test/test-sitelink.js   (the "Open on the website" button; no network). The website's repo checks that the links open with the same numbers: tools/test-botlinks.js there.
import { CALCS, handleCalc } from '../src/calc.js';
import { siteLink, withSite } from '../src/sitelink.js';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok: ' : 'FAIL: ') + m); };
const SITE = 'https://site.test/', NOW = Date.UTC(2026, 11, 28), member = { permissions: '2048' };
const START = { gear: [2, 0, 0, 60], charms: [11, 12, 18], pets: [0, 50, 0, null], herogear: [100, 120, 10, 11, 12], shards: [3040, 3, 0, 5], widgets: [3, 5], truegold: [0, 5, 0, 8, null], masters: [0, 1000], troops: [10, 11, 1e8, 2000], vip: [8, 9, 0] };
const fill = (v) => v.map((x, k) => ({ type: 18, component: { custom_id: 'f' + k, value: x == null ? '' : String(x), values: x == null ? undefined : [String(x)] } }));
const submit = (id, v) => { const it = { type: 5, member, data: { custom_id: 'c:go:' + id + '::', components: fill(v).map((c, k) => { if (!CALCS[id].fields[k].pick) delete c.component.values; return c; }) } }; return withSite(it, handleCalc(it, NOW), SITE); };
const link = (r) => r.data.components.flatMap((x) => x.components).filter((b) => b.url), fits = (r) => r.data.components.length <= 5 && r.data.components.every((x) => x.components.length >= 1 && x.components.length <= 5);
for (const id of Object.keys(CALCS)) { const r = submit(id, START[id]), b = link(r); ok(b.length === 1 && b[0].style === 5 && !b[0].custom_id && b[0].url === siteLink(SITE, id, START[id]) && b[0].url.length <= 512 && fits(r), id + ': one button, ' + (b[0] || { url: '' }).url.length + ' characters'); }
{ const it = { type: 3, member, data: { custom_id: 'c:show:charms:b.c.i:' } }, r = withSite(it, handleCalc(it, NOW), SITE); ok(!r.data.flags && link(r)[0].url === siteLink(SITE, 'charms', [11, 12, 18]) && fits(r), 'an answer shown to everyone has the button too'); }
{ const it = { type: 2, member, data: { name: 'calc' } }, r = withSite(it, handleCalc(it, NOW), SITE); ok(link(r).length === 1 && link(r)[0].url === SITE && fits(r), 'the menu links to the website'); }
{ const it = { type: 2, member, data: { name: 'gear' } }, r = handleCalc(it, NOW), t = JSON.stringify(r); ok(JSON.stringify(withSite(it, r, SITE)) === t, 'a form stays as it is'); }
ok(/&i=70$/.test(siteLink(SITE, 'gear', [2, 0, 0, 70])) && /&i=0$/.test(siteLink(SITE, 'gear', [2, 0, 0, 0])) && !/&i=/.test(siteLink(SITE, 'gear', [2, 0, 0, 1])), 'the open Infusion level goes along');
ok(!link(submit('charms', [12, 11, 18])).length && !link(submit('charms', [11, 12, 'x'])).length, 'no button under an error');
{ const it = { type: 3, member, data: { custom_id: 'c:show:charms:b.c.i:' } }; ok(!link(withSite(it, handleCalc(it, NOW), '')).length && withSite(it, null, SITE) === null, 'no website address: no button'); }
console.log(fails ? fails + ' FAILED' : 'All passed'); process.exit(fails ? 1 : 0);
