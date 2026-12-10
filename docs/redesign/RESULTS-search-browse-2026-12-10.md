# Desktop search, Browse and artist photos: lane D results (2026-12-10)

Branch `feat/search-browse-2026-12-10`, base `3957b5ee`. Built on the sandbox VM against stand-ins only;
nothing was pushed, merged or sent. The whole lane was built without a running app: every frame, DOM count
and timing below is NOT VERIFIED until the walk (section 3) has been run.

## 1. Commits

| Task | Commit | What |
|---|---|---|
| D1 | `e0e67d16` | one pure search model for the panel and the page |
| D2 | `2a2af62a` | library and outside halves, each keyed by its query |
| D3 | `815541a8` | Spotify-style top bar and quick panel; the command palette is gone |
| D4 | `0f59dd6a` | the full page: type groups, scope, rows/cards, recent searches |
| D5 | `72c11b13` | Search by sound replaces the mood search window |
| D6 | `6b5a25e8` | Browse hub and tile switcher |
| D7 | `9dfbd00c` | Charts (Deezer or ListenBrainz), Editors' picks, the library's genres |
| D8 | `11a06ee1` | Discover as one stack of music you do not have |
| D9 | `34b0d8b4` | Deezer photos for artists with none, owned or not |
| D10 | `23e09b2e` | the default Home leaves Fresh and Similar artists to Browse; the sidebar's Fresh goes |

## 2. Checks run

- 229 harness files, 2,417 tests, 0 failures (`node --test $(find src -name '*.harness.ts')`).
- `tsc --noEmit` for `tsconfig.web.json` and `tsconfig.node.json` (`--composite false`): clean apart from the
  known TS6307 noise. eslint on every changed `.ts`/`.tsx`: clean. `tools/check-names.sh`: clean.
- Guards removed or repointed with the palette (D3): `icon-button-names`, `hub-roles` (the palette's "Your mix"
  and Go to libraryMatches guards; the sidebar's `ctx.admin !== false` is the one gate left), `downloads-gate`,
  `to-fix-followups`. Each is listed in the lane report.

## 3. Walk script for the controller (boards 8a to 8p)

Run with `XDG_CONFIG_HOME=~/standins/search-browse/config`, the scratch Navidrome `~/standins/nd-p2`, the fake
lb-bot `~/standins/tools/fake_lbbot.py` (its `/__mode` knobs: delay, down, albums-down) and a scratch hub.
Heavy commands go through `~/standins/p7/heavy run search-D -- ...`. The stand-in modes each state needs:

| Board | State | Do | Stand-in mode |
|---|---|---|---|
| 8a | top bar | back/forward, round Home, field with the clear control, Browse inside the field after a divider, app menu | normal |
| 8b | field focus | focus the field, Ctrl K from anywhere; hotkeys stand down while typing | normal |
| 8c | panel, ten states | type "moth": loading-library (panel closed), library only, outside looking, outside done, outside empty, one half failed, both failed, nothing anywhere, nothing in library, long title | lb-bot normal / delay / albums-down / down; a query that matches nothing |
| 8d, 8d2 | search page | Enter on the field; type groups, caps, scope; albums delayed shows placeholders at final height | albums delay |
| 8e | rows / cards | switch the view; reload keeps it | normal |
| 8f | recent searches | empty page: four recent, remove one, clear | normal |
| 8p | Search by sound | the pinned row, the page, Play and Add to queue; the four unavailable reasons | AudioMuse: not configured, hub unreachable, CLAP off, not analysed |
| 8g | Browse hub | tiles, previews in order discover, fresh, charts, picks, genres | lb-bot normal |
| 8h | Navidrome only | only Genres is offered | lb-bot down |
| 8o | switcher | hub to a page compresses 116 to 72 px; switching is a history entry | normal |
| 8j, 8k | Charts, Picks | source switch only with both routes; ListenBrainz hides the genre chips; "still working out" | route flags |
| 8i | Genres | page opened from Browse: tiles on top, Library not selected in the sidebar | normal |
| 8l | Discover | stack of up to 20, two columns; hub preview of six; empty text | lb-bot normal / every source empty |
| 8m, 8n | artist photos | Home's artists, the artist grid scrolled through 300, the star artist | fake lb-bot pictures fixture; the P2 artists |

## 4. Old and new matrix (reasoned from code, not run)

| Server | Search | Photos | Browse |
|---|---|---|---|
| new lb-bot, new hub | everything | Deezer photos for artists with none, lb-bot images on similar artists | all tiles by capability |
| old lb-bot, new hub | outside artists carry no `imageUrl`; an album outage reads empty, as today | the pictures route answers 404: `ok:false`, the queue stops for the session, every picture is the server's | Charts/Picks by route flags |
| new lb-bot, old hub | no `images` key (dropped silently) | the route is not advertised, so no request is made | tiles follow the advertised routes |
| both old | every new surface still draws | none | Genres only if no route is advertised |

## 5. NOT VERIFIED

**Watched running: nothing in this lane.** No frame, DOM count or timing was taken.

**Reasoned from code or run as a harness only:**
- every CDP frame the plan asks for in D3 to D9, and the DOM budgets (panel, page with 50 rows per group, the
  300-artist scroll, requests no more than ceil(visible/20) per screen);
- that a photo arriving moves no box (a source guard only);
- the owner's GPU timings and the real feel of the compress animation;
- the real star (Navidrome's placeholder on a collaboration credit) and which artists it affects;
- real MusicBrainz and Deezer answers (the plan's stand-ins stand in for both);
- a real old-settings import through `migrateSettings` (source guard only);
- the four AudioMuse unavailable reasons against a real hub.
