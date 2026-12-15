# Search and Browse, round 2 (2026-12-16)

Fixes for the owner's ten notes on `fix/search-browse-audit-2026-12-15` @ `f8a1be4d`, on branch
`fix/search-browse-round2-2026-12-16`. Built and walked on the sandbox VM against stand-ins
(`electron-vite dev`, real wheel and click input over CDP, screenshots looked at).

| # | Note | Cause | Change | Seen on the VM |
|---|---|---|---|---|
| 1 | Hub rows pop in, several times | A hub row drew nothing until its feed answered unless it had answered before; the Discover stack was re-dealt at every source's answer (4 cards, then 6, the page under it moving 100 px each time); the skeleton tile was 13 px taller than a tile | Every hub row holds its place with a skeleton from the first frame; cards that replace a skeleton rise and fade in, staggered 30 ms; the Discover stack waits for all its sources (4 s at most); skeleton tile height measured to the tile's | Empty cache, staggered delays: the five headers stay at the same y from 420 ms to the end (1 px wobble); 30 arriving elements |
| 2 | Tile row never leaves | It sits outside the page's scroller by design | Past 48 px of scroll the row folds to a 36 px notch (names only) with a line under it; it opens again at the top. A page with under 200 px of scroll keeps the full row | Hub 116 to 36 and back; Charts, Picks, Fresh, Discover 72 to 36 and back; Genres (not scrollable) stays |
| 3 | Elements grow a moment after a page change | The page rises 8 px into place; that overflowed the content column behind the frame, whose 12 px scrollbar showed for about 150 ms (content 1600 px wide, then 1612) | The Browse frame's body, and the Library frame's, clip the rise | Width constant at 1612 through tile clicks and Library tab clicks |
| 4, 6 | Picks chips off the left edge; chips too close to the tiles | Filters sat in a bar outside the content with its own padding; Charts corrected for it, Picks did not | On a Browse page the filters are the first row of the scrolling content: same left edge as the grid, same gap as the Genres page, and they scroll away with it | Chips x = 272 = grid x on Charts, Picks, Fresh; first row at y 149 on all, as Genres |
| 5 | Charts source control | It only renders with two sources; the chip rows could squeeze it until "ListenBrainz" was cut off, leaving one word that reacted to the pointer | The switch keeps its width and sits at the top right of the chips' row | Both labels at 960 px and 1440 px. Not seen: the owner's 25 genres |
| 7 | Fresh's bar | The count and Following were still passed to the old page header | They sit at the right of the filters' row | Screenshot |
| 8 | Retry looks like nothing happened | A failed query stays failed while it refetches, and a fail-soft feed answers `null` again without loading | A pressed Retry shows for at least 600 ms: the search page's line stays and reads "Retrying…", the header says "looking for more"; Charts and Picks show their loading state | 0 ms "Retry", 31 ms "Retrying…", 635 ms "Retry"; the relay logged the second request |
| 9 | Search progress line stutters | It animated a background position, repainted on the main thread every frame | The moving part is a pseudo-element moved by `transform` | Animation running on `::before`. Smoothness itself is not judged on the VM |
| 10 | First open of Fresh or Browse hangs on the spinner | Not found | None | Not reproduced: Fresh opened in 1.0 s right after launch; with every lb-bot answer held 20 s the hub stayed responsive (75 frames a second, no long tasks) |

Checks at the tip: 2,468 harness tests pass, `tsc` clean on both configs, eslint and stylelint clean on the changed files.

## Not verified

- The owner's GPU, a production build, real MusicBrainz, Deezer and lb-bot.
- Note 10. The owner's build is the packaged app (backlog S-152), so it is not the dev server compiling a page on first open. The spinner on the hub can only be the page's code still loading, which on a packaged app means the renderer was busy; what keeps it busy just after launch on the real library (restoring the saved query cache, the lb-bot index mirror catching up, 200 Fresh covers) is a guess the stand-in's 60-album library cannot test. A performance recording of the first open after launch on the workstation would settle it.
- Motion smoothness (notes 1, 2, 9): the VM's renderer is not the workstation's.
- The Library frame's clip was checked for width only, not walked page by page.
- Retry on the quick panel (it shows placeholder rows while the retry is out; same hook, not walked).

## Left as found

- Fresh's filters wrap to two lines at 1440 px (period and sort under the scope chips).
- The app's ordinary page push moves 18 px sideways inside the same content column; whether that shows a horizontal scrollbar for its 220 ms was not measured.
