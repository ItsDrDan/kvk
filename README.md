# KvK Signup

A signup page for a Kingshot kingdom's KvK prep week. Personal project: not a study game, so `meta.json` has `"display": false`.

## What it does

- **Sign up:** each member types what they plan to spend on each prep day and picks the times they could hold a King's Castle position.
- **Schedule:** when two members want the same time, it goes to the one who gains the most points from the buff. A higher-ranked member is moved to another time they picked before anyone is left out. Officers can set any slot by hand, then publish.
- **Rallies:** members give their role, march size and rally capacity. Officers build teams with one tap and adjust them.
- **Messages:** ready-to-paste text for Discord or game chat (schedule, reminder, who is missing, rally teams). Officers can post straight to a Discord channel.
- **Reminders:** a member's phone shows an alert before their slot while the page is open. An officer's open page can post a Discord reminder before every slot.

## Files

| File | Job |
|---|---|
| `index.html`, `app.js` | the page |
| `engine.js` | points, ranking, slot assignment, team building (no page code) |
| `store.js` | storage: Firebase when `config.js` has a config, this device only otherwise |
| `config.js` | Firebase web config |
| `firebase-rules.json` | database rules to paste into the Firebase console |
| `tools/test-engine.js` | `node tools/test-engine.js` |
| `bot/` | Discord bot (slash commands, automatic slot reminders). See `bot/README.md` |

## Firebase (set up 2026-12-14)

- Project **kvk-signup** (id `kvk-signup-d6fda`), in the ItsDrDan Google account, free Spark plan. It is separate from the class games project (`finalboss-classgame`), which was not opened or changed.
- Realtime Database (us-central1) with the rules in `firebase-rules.json` published. If you edit that file, paste it into the console again: Realtime Database → Rules.
- Anonymous sign-in is on. Gemini, Analytics and Hosting are off.
- The web config is in `config.js`.

## Live site

https://itsdrdan.github.io/kvk/ (GitHub Pages, repo `ItsDrDan/kvk`, branch `main`). Share it as `https://itsdrdan.github.io/kvk/?k=<kingdom number>`. The first person to tap "Set up" for a kingdom number becomes its lead officer.

## Still to do

1. Set up the real kingdom on the live site.
2. Add the Discord webhook link on the Officers tab and send a test post.

## Numbers to check

- Point values in `engine.js` were typed in by hand from the public Kingshot Optimizer event tables (their terms don't allow automated copying). Officers can edit every value on the Officers tab.
- The three default positions and their 10% buffs are placeholders. Replace them with the real names and buff sizes from the King's Castle screen.
- "Extra points" = buff % × the points from work that buff speeds up. It is an estimate for ranking, not an exact score.

## Known limits

- Each member is tied to the device and browser they first used. On a new device, an officer can fill in for them.
- Discord reminders are only sent while an officer has the page open with reminders turned on.
- Anyone with the kingdom link can read names, tags and Discord user IDs. The Discord webhook link is readable by officers only.
