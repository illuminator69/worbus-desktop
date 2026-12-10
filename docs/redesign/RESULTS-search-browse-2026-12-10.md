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

## 6. Walk on the VM (2026-12-10)

Section 3 has now been run, in part. Read sections 1 to 5 as written before the walk; this section says what was
watched. Everything here was seen on the sandbox VM (GNOME on Wayland, the window locked and occluded, a nested
software renderer), never on the owner's GPU. Fixes the walk forced are in `13b0cda9` (W1, W2 below) and the review
fixes in `b5f733d6`.

**Desktop stack for the Discover page (design section 6).** After the owner's ruling the desktop stack is **four
sources (fresh, similar, chart, picks), dealt f1 s1 c1 p1 f2 ...**, plus **one row above it**, "Your weekly playlists
and the albums from them" (ListenBrainz playlists first, then the weekly-missing albums as Not in library + Get;
nothing when both are empty). Catalogue id `weekly-playlists` replaces `listenbrainz` and `weekly-missing`.

### Builds and stand-ins

- Desktop: `electron-vite dev` from `~/src/wt/search-D` (CDP 4967), its own `XDG_CONFIG_HOME`, cast discovery stubbed,
  Chromium's outside network refused (proxy `:9`, loopback bypassed).
- Navidrome: the scratch `nd-p2` (4950). Fake MusicBrainz and ListenBrainz (4960), fake Deezer (4961, modes ok / fail /
  empty; genre 106's editorial selection is empty), fake AudioMuse (4962), lb-bot lane S `edc6fa9` (4963, its Deezer
  pointed at 4961), a relay between hub and lb-bot (4966, status and delay overrides), hub lane H `76d39ae` (4964).
- Old side for the matrix: lb-bot `45c5189` and hub `f3f6351`, both `git archive` copies run as the same stack.
- The stand-in Deezer first served SVG art without a CORS header; the app rejects an `xml` content type as "not an
  image" and `fetch` needs CORS, so no photo could land. That was the stand-in, not the app. It now serves a PNG with
  `Access-Control-Allow-Origin: *`. Real Deezer's CDN headers are NOT VERIFIED (see section 5).

### States, verdicts and frames

Frames are DSF 1 at 1280 x 800 (a 1214 x 731 viewport) under `~/standins/designs-2026-11-14/search-browse-D/shots/`.

| Board | State | Verdict | Seen |
|---|---|---|---|
| 8c | panel: library only, outside looking, one half failed, both failed, nothing in the library, nothing anywhere, short query | PASS | `8c-*.png`. After W2 an owned artist is no longer listed twice. |
| 8d | page: groups, scope outside + songs, albums delayed (placeholders), both failed with an empty library, nothing | PASS | `8d-*.png`; a failed half keeps its group with a Retry; Retry returns to "looking". |
| 8e | rows / cards, both halves failed and an empty library | PASS | `8e-*.png`. Counts below. |
| 8g | Browse hub: previews of six, a rank badge on Charts | PASS | `8g-browse-hub.png` (338 nodes). |
| 8o | hub to a page compresses the tile row 116 to 72 px, one history entry | PASS | `8o-charts-from-hub.png`; 116 at 0 ms, 73 at 400 ms, 72 at 900 ms (page clock). |
| 8i | Charts failing (Rock): "Couldn't load this list." with Retry | PASS | `8i-fail-charts-rock.png`. |
| 8i | Picks failing (Rock) | PARTIAL | reads "Nothing here for this genre.", not the failure line: lb-bot's `deezer_editorial` swallows a Deezer error and answers 200 with no albums, so the client cannot tell an outage from an empty selection. Server side, lane S. |
| 8i | empty genre 106 / Rap chart empty | PASS | "Nothing here for this genre." (`8i-empty-*.png`) |
| 8j | ListenBrainz-only chart | PARTIAL | the empty wording ("Nothing on this chart right now.") only; the fake ListenBrainz chart has no rows, so a filled one was not drawn. |
| 8h | Discover: the weekly row on top, then the four-source stack | PASS | `8h-discover-weekly-row.png`: two playlists, then two "Not owned" album tiles. The Get control is a hover state and was not captured; `albumsCarryGet` covers it as a harness test. |
| 8k | artist photos | PASS | `8k-artists-photos-top.png`: the placeholders and the photos fill the same 207.5 px squares (no box moved), 30 artists in 3 requests of at most 20 names on the first scroll, none on a second visit. |
| 8m | Navidrome only (lb-bot and relay stopped) | PASS | `8m-browse-lbbot-down.png`: Browse offers Genres only, no hole; the panel still answers from the library. |
| 8n | old hub + old lb-bot | PASS | `8n-old-browse.png`, `8n-old-artists-no-photos.png`: Genres only, no picture request is made, Navidrome's own star placeholder stays, the panel has no Search by sound row and no outside half. |
| reduced motion | `prefers-reduced-motion: reduce` | PASS | panel animation 0.11 s becomes 0 (1e-05 s); Browse had 15 animated or transitioned nodes, now 0. |
| keys | Tab closes the panel, Escape closes it then clears, Ctrl K focuses the field, IME composing is ignored | PASS (Tab, Escape, Ctrl K); IME NOT VERIFIED in a running app (harness only) |

Walk defects found and fixed: **W1** the window opened blank because `NativeMenuSyncEffect` sits above the router and
used `useNavigate` (now `openSearchPage()`, with a guard harness); **W2** `search3` artists carry `musicBrainzId`, which
the Subsonic normaliser dropped, so outside artists could not be matched to library ones (now kept, with a harness).

### DOM node counts (nd-p2; the plan asked for 50 rows per group)

| Surface | Nodes |
|---|---|
| quick panel, 9 rows ("hollow") | 100 (about 11 per row, so about 290 at the 26-row cap) |
| Browse hub | 338 |
| search page, rows view, 37 rows ("kiosk": 4 + 14 + 19) | 1,295 (about 35 per row) |
| search page, cards view, the same 37 | 478 (about 12 per row) |
| search page, rows view, 71 rows (earlier run) | 2,817 |

**50 rows in every group (150 rows) could not be built: nd-p2's largest group is 19.** Extrapolated at the measured
per-row cost, rows would be about 5,000 nodes and cards about 1,800. The rows view is over the review's budget at that
size; this is a concern, not a measured number.

### Timings (VM, page clock, MutationObserver; not the owner's GPU)

Last keystroke to the first library row naming the query, fresh queries: 102, 95, 105, 101 ms (a fifth, 14 ms, was
already cached). The panel's own debounce is 60 ms. Panel fade: 0.11 s. The first screenshot of a locked, occluded window
takes 10 to 70 s; `requestAnimationFrame` never fires there, so no frame-based figure was taken.

### Old and new (section 4 now run)

| Server | Seen |
|---|---|
| old hub + old lb-bot | no photos, no picture request, Browse Genres only, panel without the outside half, no error anywhere |
| new lb-bot, new hub, lb-bot down | Browse Genres only, panel from the library only |
| album outage (relay returning 502 for the album lookup) | the albums half reads empty with its failed-half Retry on the page, as today's wording; see 8d |

Mixed pairs (new lb-bot with old hub, old lb-bot with new hub) were not run.

### NOT VERIFIED

**Watched running:**
- the owner's GPU timings and the feel of the compress and the panel fade (the VM window is occluded; its transitions can
  be late);
- the Get button on a weekly Not owned tile (hover state; harness only);
- the 300-artist scroll (nd-p2 has 30), and the request bound for it;
- recent searches (8f) and the four Search by sound unavailable reasons (8p): the AudioMuse reason probe is cached, and
  the walk ran out of time before these two;
- the mixed old/new pairs, and Genres opened from Browse (8i in the walk script);
- 150 rows on the search page (above).

**Reasoned from code, never run here:**
- the real Navidrome star on a collaboration credit;
- real MusicBrainz and real Deezer answers, and whether Deezer's image CDN sends a CORS header the app's `fetch` accepts;
- a real old-settings import through `migrateSettings` (v43 `homeItems?` guard) and the `app.store` v7 `dropCommandPalette` migration;
- IME composition against a real input method.

### 6a. Walk addendum (2026-12-11)

| Board | State | Verdict | Seen |
|---|---|---|---|
| 8i | Genres opened from Browse | PASS | `8i-genres-from-browse.png`: the tile switcher is on top, Library is not selected in the sidebar. The Library frame's own chip row (Artists, Albums, ...) still sits above the switcher, as the lane report's backlog line says. |
| 8f | recent searches | PASS | `8f-recent-searches.png`: entries listed newest first, each with a remove control and a Clear all. The "hollowhollow" entries come from my driver script appending to a field it did not clear, not from the app. |
| 8k | artist grid, D9 | PASS, count limited | the first scroll through the 30 library artists made 3 requests to `/api/artist/pictures` (20, 8 and 6 names, none over 20); a second visit made none (the persisted picture cache). The 300-artist figure was not run: nd-p2 holds 30. |

Not run, still NOT VERIFIED: the four Search by sound unavailable reasons (8p: the AudioMuse probe is cached for the session
and the walk stopped short of restarting the app per reason), the mixed old/new pairs, the Get button on a weekly tile
(hover state), and 150 rows on the search page.
