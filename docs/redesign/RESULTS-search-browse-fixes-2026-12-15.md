# Results: desktop search and Browse, audit fix round (2026-12-15)

Branch `fix/search-browse-audit-2026-12-15`, cut from `feat/search-browse-2026-12-10` at `f06ea53c`. Nine commits.
Plan `PLAN-feishin-search-browse-fixes-2026-12-15.md`, audit `AUDIT-feishin-search-browse-2026-12-15.md`.
Built on the sandbox VM: three implementers in batches, one whole-branch reviewer, one fix round, and a walk by the
controller. Stand-ins only. Nothing pushed, merged or deployed.

## What changed, by audit finding

| Audit | Change | Seen in the app |
|---|---|---|
| A0 pages do not scroll | Search page, Browse hub and sound results have a scroll area; `ForkListPage` keeps its place | Wheel: search 0 → 613, hub 0 → 720, Charts, Picks, Fresh, Discover all move (`v-search-all.png`) |
| A1 transparent panel | Panel uses the opaque background token, with the popover's border and shadow | `v-panel-hover.png`: nothing shows through |
| A2 songs cannot be played | **R1 (owner):** the original window's four buttons (Play, Play next, Add to queue, Save to playlist) on library rows in the panel, the page rows and the cards; the dead double-click is gone | Play: player bar shows the song, hash unchanged; Save to playlist opens the modal (`v-row-hover.png`, `v-search-cards2.png`, `v-playlist-modal.png`) |
| A3 panel jumps | Two reserved rows, one animated grow or close, no rows carried across a cleared field | Trace for "moth": outside closes 537 → 485 → 405 px in two smooth runs; after clear + "w" no "moth" row |
| A4 owned artist "Not in library" | The library decides for artists (50 asked, display cap in the model); `inLibrary` badge | "kiosk": Pale Kiosk under "Also in your library" (`f-panel-kiosk.png`) |
| A5 tiles not persistent | Browse is a layout route; one tile row for all six pages | The same DOM node survives hub → Charts → Picks → Fresh → Discover → Genres and five Backs; tile 116 → 72 px while the page rises 8 px; 72 → 116 on Back |
| A6 All view | 4 artists, 6 albums, 8 songs, 4 playlists with "See all N"; metadata column; 56 px rows | Songs header at 861 px for "kiosk"; 1,053 nodes |
| A7 Back loses place | Scroll persistence on the page | Wheel to 600, open an album, Back: 600 |
| A8 card placeholders | Card-shaped skeletons | Not seen with delayed lookups (see below) |
| A9, A18 top bar | One selected fill for Home and Browse, Home 40 px, group centred, leftover text cleared | Field 520 px, group centre = window centre at 1,440, 1,000 and 900 px (`f-hub.png`) |
| A10, A11 badges, headings | One pill and one rank chip; one row header with See all at the right | `f-hub.png`, `v-browse-_browse_charts.png` |
| A12 Genres | `/browse/genres`: coloured tiles with counts (R3) | `v-browse-_browse_genres.png` |
| A13 keyboard | Combobox and listbox roles; Retry reachable by arrows; one highlight | Roles read from the DOM; hover then ArrowDown leaves one highlighted row. Retry by keyboard not walked |
| A14 Charts chrome | No title band; chips left, source control right; skeleton tiles | `v-browse-_browse_charts.png` |
| A15 tiles | Five fixed hues, two-line text, saturate and dim instead of opacity | `v-browse-900.png`: no clipped name at 900 px |
| A16 chips | Shared chip on search type and scope and on Charts genres; Rows/Cards as icons | `v-search-cards2.png` |
| A17 panel details | Sound row sized as a row, ↵ in the footer, progress line, reposition on resize | Footer and row seen; progress line and resize not walked |
| A19 sound page | Shared rows, actions only with results, new empty text | Empty text seen; no rows to see (stand-in AudioMuse answered nothing for "kiosk") |
| A20 recents | Pushed on open and play from the page | Not walked |

Screenshots are in the session scratchpad on the VM and do not travel.

## Review and fix round

Whole-branch review: no critical findings, six important. Five were fixed with three faults the walk found
(commit `2301b901`): the search field had shrunk to 282–314 px (now 520), the pill was cut off on Discover's small
covers, an "In your library" row sat under a "Not in your library" header, the search-by-sound row had no hover on
the page, the ringed tile was dead on `/fresh/following`, a scope chip said "In library", Fresh lost its count,
pointer highlight could scroll the list. The reviewer's first finding (the hub cannot scroll to its end) did not
reproduce: at the bottom the last element ends 80 px above the scroller's edge.

## Rulings built

R1 (owner): the original four buttons. R2 to R7 as the plan lists them, accepted by the owner on 2026-12-15.
R2 reverses the revisions note (two reserved rows, not seven); R3 reverses the brief (Genres as a Browse page);
R7 reverses the brief (tile text wraps).

## Left as is, for the owner

- While typing, library rows for a shorter prefix can show for a moment ("mot" gave 14 rows, 680 px, before "moth"
  gave 7): the library half is not animated, by the plan.
- Cards view, All: six albums in a five-column grid leave one on a second row.
- Charts with one source has no segmented control, so its caption has nowhere to show.
- An owned artist ranked past 50 for a very common word can still be missed.

## NOT VERIFIED

- Everything on the owner's GPU and in a production build; all numbers are from the VM's dev build.
- Get buttons (the stand-in lb-bot had downloads off); real MusicBrainz and Deezer; IME.
- Delayed and failing outside lookups after the build (card skeleton stability, Retry by keyboard).
- The panel's progress line and its reposition on resize; recents from the page; sound results with rows.
- The frame's short-window rule beyond one reading (tiles 72 px at 1,280 × 600).
- The eleven `ForkListPage` pages were opened without error; only Charts, Picks, Fresh and Discover were wheeled.
- Screen-reader behaviour of the combobox.
