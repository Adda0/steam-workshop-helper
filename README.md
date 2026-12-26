# Steam Workshop Helper

A userscript that hides Steam Workshop items you are already subscribed to, so browsing shows only what is new to you.

## Panel layouts

The header offers three layouts, remembered across pages:

- **Wide** shows the full controls described below.
- **Collapsed** leaves only the status line and layout controls.
- **Icon side panel** is a tall, slim rail of one-click actions with explanatory mouse-over tooltips. The filter shows
  the subscribed/total count under its icon, and filter/copy settings sit in smaller buttons beside their actions.
  Other actions span the full row. Filter mode, copy options, sorting/filtering by details and page collection open in
  small popovers beside the rail instead of taking space in it. Press **Escape** or click elsewhere to close a
  popover. Unavailable actions stay in place but are disabled, and the rail scrolls when the viewport is too short for
  every icon.

The panel starts in the bottom-left corner on lists, and in the bottom-right one on collections and single items. Drag it
by its header, or by the move button there, to put it anywhere; clicking the move button sends it to the bottom corner
of the other side. Lists remember their own place, and collections and single items share another. A place is kept as
the distance from the nearest edges, so the panel stays at its side when the window or the panel changes size.

## List actions

The panel offers these actions:

- **Hide Subscribed Items / Show All Items** toggles the filter. The drop-down next to it picks what the filter does:
  - **Hide** hides items you are subscribed to.
  - **Dim** keeps them in place but fades them out.
  - **Only subscribed** does the opposite and hides everything you are _not_ subscribed to.

  Both settings are remembered across pages, and items you subscribe to while the filter is on are filtered right away.
  The panel's header shows how many items on the page you are subscribed to and how many are hidden as not interesting
  (`3/30 subscribed, 2 not interested`).

- **Open Listed Items (N)** opens the `N` items the filter keeps in new tabs: all items while it is off, otherwise the
  unsubscribed ones (or the subscribed ones in **Only subscribed** mode; dimmed items are not listed). Your browser may
  need you to allow multiple pop-ups for the site.
- **Review One by One (N)** goes through the same `N` items one at a time instead of opening them all at once. Each item
  shows as a light preview over the whole window. In windows at least 1200px wide it has three columns:
  - Left: the image, the item's numbers (updated, posted, subscribers and how many stayed, favourites, views, size,
    rating, comments, change notes, author), its tags and all its screenshots. Clicking a screenshot enlarges it in
    place of the image; clicking it again brings the image back.
  - Middle: the full description.
  - Right: required items you are not subscribed to, replacements and compatibility reports (RimWorld), your note,
    tracked collections the item is in, a possible conflict named in the description, the next five items, and the
    buttons with their keys.

  Narrower windows show the same in one column, except the next items, with the buttons in one line at the bottom and
  the screenshots behind a **Screenshots (N)** toggle.

  If the item requires other items you are not subscribed to, **Subscribe with Required** is available next to
  **Subscribe**. If the item's page could not be read, the preview says its required items are unknown instead of
  claiming there are none.
  - **Subscribe** subscribes to the item and moves on. Its required items are not subscribed.
    On an item you are subscribed to, the button is **Unsubscribe** instead: it takes the subscription back and stays on
    the item. Required items stay subscribed.
  - **Subscribe with Required** also subscribes to everything the item requires, however deep the chain goes, like
    Steam's own **Subscribe to All** button.
  - **Not Interested** hides the item from every list from now on, and moves on.
    On such an item, the button is a yellow **Undo Not Interested** with a crossed-out icon, and stays on the item.
  - **Later** moves the item to the end of the review.
  - **→** moves on without deciding; **←** goes back, e.g. to undo **Not Interested**. Left of them is your place (3/30).
    **Full Page** opens the item's Steam page, e.g. for screenshots, required items or comments. The page has its own
    **Next Item** and **Later** buttons, which load the next one in the same tab, so you can also review on full pages
    throughout. **Not Interested** moves on too; if you undo it, you stay on the item. **✕** next to them stops the
    review and forgets the rest. Middle-click or **Ctrl**+click opens the page in a background tab instead.

  Keys: **S** subscribe or unsubscribe, **A** subscribe with required, **X** not interested (**←** then **X** to undo), **L** later,
  **→** next, **←** previous, **O** full page, **↑**/**↓** scroll, **Escape** close.

  Preview details come from the Steam Web API, 100 items per request, and each reviewed item's own page is fetched
  once to read its required items, screenshots, author, rating and counts (no images or scripts from it are loaded).
  Screenshot thumbnails load only while they are shown, and only the next item's image is loaded ahead.

  Closing the preview (**✕** or **Escape**) keeps your place: **Resume Review (N Left)** continues from there on any
  list, even after a browser restart. There is one review at a time: starting another while one is unfinished asks
  whether to resume it, add the newly listed items to its end or start over.

- **Not Interested (N)** lists all `N` items you hid that way, on any page, and restores them one by one. Items you are
  subscribed to are never hidden as not interesting.
- **Subscribe to Listed (N)** subscribes to the `N` unsubscribed items among them, including items from collected
  pages, and skips those already subscribed. It requests one item at a time and reports progress and failures; retry
  after a failure, or after it stopped early, to process the remaining items. Required items are not subscribed
  automatically. Successfully subscribed items update the filter immediately.
- **Copy Listed … (N)** copies the same `N` items to the clipboard instead of opening them. The drop-down next to it
  picks the format, remembered across pages:
  - **IDs** / **URLs**: one workshop ID or item URL per line. Tick **Titles** to add each item's title after a tab, so
    a paste into a spreadsheet gives two columns.
  - **IDs, comma** / **IDs, semicolon**: all IDs on one line, e.g. for game server configs.
  - **steamcmd**: one `workshop_download_item <appid> <id>` line per item.
  - **CSV (details)** / **JSON (details)**: one row or object per item with its ID, app ID, title, last-updated
    date, file size, subscriber and favorite counts, tags and URL, fetched from the Steam Web API (no key needed).
    Fetching happens on the first copy, 100 items per request, with a progress label; later copies reuse the cache.
- **Page Order** drop-down sorts the listed items, on the page and in open/copy order: by last update, subscriber
  count or file size (either direction), by title, by share of subscribers who stayed, by favourites per subscriber,
  or by subscribers per day since release (which surfaces new mods that "most subscribed" buries). The ratio sorts
  require at least 100 subscribers so tiny mods do not fill the top. The drop-down next to it shows only items
  updated within the last 30 days, 6 months or year. Both fetch the Steam Web API details on demand and are
  remembered across pages; items whose details are unavailable sort last and are hidden while an age filter is on.
- **Any Game Version** drop-down looks for items tagged for one game version, such as `1.7` or `Build 42`. **Find
  Versions…** loads the versions the listed items are tagged with. The chosen version is remembered per game. The
  drop-down next to it picks what happens to the other items:
  - **Hide Others** hides them.
  - **Dim Others** keeps them in place but fades them out. Like hidden items, they are not opened, copied or
    subscribed to.
  - **Badge Others** only marks them with a **Not Tagged …** badge; they still count as listed.

  Not every game tags versions, and a missing tag does not prove that an item is incompatible.

- **Card Info** adds a line to every card, such as `1.7, 1.6 +2 · updated 3 weeks ago · 19K subs · 81% kept`: the newest
  game versions it is tagged with, its last update, its subscribers, and the share of everyone who ever subscribed that
  still is. Hover it for the exact numbers. It is off by default, because it fetches the details on every page.

- **Add Next N Pages** (browse pages and user workshop lists) appends the next `N` pages below the current Steam results.
  Cards follow the active filters, and **Open Listed Items**, **Copy Listed …** and other listed actions include them.
  Cards sort within each page so that newly loaded items stay below earlier results. Change `N` in the panel.
  Click while a load runs to stop it; **✕** clears added pages. Steam’s normal pagination still works and starts a fresh list.
- **Load on scroll** is off by default. Turn it on in the panel (under **Page collection** in the icon rail) to load
  one page at a time near the end. After three pages in a row with no new matches, click **Keep Looking** to continue.
  A failed page can be retried without losing what has already loaded.
- **Subscribe / ✓ Subscribed**, **Not Interested / Undo Not Interested**, **Note & Tags**, and **Add to Comparison**
  (single item pages) act on the item you are viewing without scrolling through the page. They stay visible while the
  panel is collapsed, and are icons in the icon side panel, as are **Preview**, **Mod Reports** and **Replacements**.
  Notes and tags are the same private ones as on cards.
- **Replacements** (RimWorld item pages and previews) links to known alternatives from
  [Mlie’s Use This Instead database](https://github.com/emipa606/UseThisInstead), with the RimWorld versions the
  database lists for each. The helper fetches the public list without sending it your Steam item IDs or subscriptions.
  Suggestions are not a guarantee of save compatibility and do not change your subscriptions or load order.
- **Mod Reports** (RimWorld item pages) and **Compatibility Reports** (previews) show versions reported working by
  [Mlie’s No Version Warning](https://github.com/emipa606/NoVersionWarning) and results from the
  [Rimworld Multiplayer compatibility list](https://github.com/General1337/RimworldMP-Compatibility/blob/main/COMPATIBILITY.md).
  Community reports don't override Steam's version tags or guarantee compatibility. An unlisted mod's status is unknown.

## Card actions

Hovering or keyboard-focusing a card reveals small icon buttons: add a private note, pick the item for comparison,
preview it on its own, or mark it **Not interested** without starting a review.

- **Compare (N)** lists any number of picked items in a table, one row each: last update, size, subscribers, favourites
  and the ratios. Click a column to sort by it, again to reverse, and once more for your own order. Set that order by
  dragging a row's handle, or focus the handle and press **↑**/**↓**.
- **Notes & Tags (N)** stores private notes and tags per item, shown on its cards, with JSON export and import for
  backup.
- **Hide Rules (N)** hides items for good by title or description keyword, or by author Steam ID. **Hide Author** in
  a preview adds such a rule. Rules can be removed again in the dialog.
- **Seen** marks items you scrolled past for a second or opened. The drop-down fades them or shows only new items;
  the list is capped at 5000 IDs and can be cleared.
- **Conflict Hint** is a badge on cards whose description warns about incompatibility; hover it for the sentence.
  It never hides anything.

## Backup

**Back Up & Restore** saves what the script remembers to one JSON file: settings, notes, hide rules, not-interested and
seen items, tracked collections, subscription snapshots, the **What Changed?** baseline, the imported mod list and an
unfinished review. Restoring adds the file to what is already stored; where both have an entry, the backup's is used,
except that a review already going on stays. Invalid entries are skipped. The subscribed list is not included: an
outdated copy would hide items you are not subscribed to, so load it from Steam again.

**Automatic Backup** in the same dialog saves such a file to your downloads every day, week or month. It runs when you
visit a Workshop page and the last file is old enough. A browser set to ask where to save each file asks every time.

It can also upload backups to a WebDAV server on such a schedule. For Nextcloud, create a folder and an app password
(**Personal settings → Security → Devices & sessions**), and enter the folder as
`https://<server>/remote.php/dav/files/<user>/<folder>/`. **Save & Upload Now** tries it right away.

- Several browsers and computers can share one folder. Every upload is a new file named with its date, time and browser;
  change the name in **This browser** to tell them apart. Backups are not merged; see [Sync](#sync) for that.
- **Keep** picks how many uploads of this browser stay: all of them, or the newest 5, 10 or 30. Older ones are deleted
  after its next successful upload. Uploads of other browsers and any other files are never touched.
- **Restore From Server** lists the uploads of every browser, newest first, and restores the one you pick. In a new browser, enter the
  server and use it before anything else: it uploads nothing.
- A failed upload is tried again after ten minutes. Once a backup is a day late, the button says **Uploads Fail** and the
  dialog tells why.
- The userscript manager stores the address, user name and password unencrypted. They are never part of a backup.
- The script may contact any server (`@connect *`), as it cannot know yours. Tampermonkey asks before the first upload.

### Sync

**Sync with my other browsers through this folder** in the same dialog keeps several browsers and computers in step through
one file, `steam-workshop-helper-sync.json`, in the WebDAV folder. Enter the same folder and turn it on in each of them.

- Everything in a backup is synced, deletions included. Exceptions are the panel's mode and position and the backup and sync choices,
  which stay with each browser. The subscribed list is not synced either: load it from Steam.
- A browser syncs when you open or return to a Workshop page, at most once a minute, a few seconds after a change, and when
  you leave its tab. If you close the browser within seconds of a change, that change waits for its next Workshop page;
  **Sync Now** makes sure.
- Browsers that were both used before they synced are merged entry by entry. If both changed the same one, a change
  outweighs a deletion, both texts of a note and both snapshots are kept, and the newer mod list or tracked collection is used.
  For settings, the ones on the server are used. A new browser therefore takes over your settings and adds its own entries.
- Two browsers writing at once do not overwrite each other if the server supports ETags, as Nextcloud does.
- Every browser needs the same version of the sync file's format; one that is too old says so and changes nothing.
- Sync is not a backup: deleting something deletes it everywhere. Keep the automatic uploads on.
- A failed sync is tried again after ten minutes. After a day of failures, the button says **Sync Fails**.

## Collection tools

On a collection page, **Collection** opens a dialog that shows how much of the collection you already have,
estimates the total size of the items you are missing (downloads may be compressed), checks the collection's health
(removed, banned, or not updated for over a year, each linked), and tracks the collection: items of tracked
collections get an **In N tracked collections** badge on browse pages. **Refresh** re-reads a tracked collection,
including nested collections.

For RimWorld collections, **Check Collection** looks up requirements in the
[RimSort Steam Workshop Database](https://github.com/RimSort/Steam-Workshop-Database)
and known conflicts in [RimSort Community Rules](https://github.com/RimSort/Community-Rules-Database).
It includes nested collections, distinguishes required DLC from Workshop dependencies, and says when metadata is missing.
The databases are loaded on demand, matched locally, and never change subscriptions or the load order. The Steam
Workshop Database is large, so the browser keeps the part the script needs for a day; an older copy serves when the
download fails.

## Mod manager handoff

For RimWorld pages, **Copy for Mod Manager** copies the listed items (or the compared items, or the kept items of a
finished review) for the mod manager you pick: one Workshop URL per line for
[RimStack](https://github.com/AdamChlupacek/RimStack), one Workshop ID per line for
[RimSort](https://github.com/RimSort/RimSort). The dialog says where to paste them. Items of other games, and items
whose game Steam does not confirm, are listed and skipped.

**Import Active List** pastes or loads a RimWorld active-mod list (RimSort/RimStack text lists, `ModsConfig.xml`, or
RimSort JSON) and remembers it as a snapshot. Package IDs are matched to Workshop items with the RimSort Steam Workshop
Database, loaded when you import. Cards of matching items get a badge: **In active-list export** when the list names the
Workshop item, **Package in active list** when it names its package ID. The preview and item pages say the same next to
the subscription state. Both features are read-only: they never change subscriptions or any mod manager's load order.

## My subscriptions

**Subscriptions (N)** loads your own subscribed items from your Steam workshop pages and caches them with titles.
Loading requires a Steam login; every button that changes subscriptions acts only when you click it.

- Saved items count as subscribed everywhere, even where Steam does not mark them. Steam never does on user workshop lists,
  so load your subscriptions once for the filter to work there.
- The saved list keeps itself up to date: it gains what you subscribe to with this script or on an item's own page, and
  every item a visited page marks as subscribed. **Reload From Steam** is only needed after changes made elsewhere,
  such as unsubscribing in the Steam client.
- Each row offers **Unsubscribe**, with a title filter to find candidates; failures offer a retry. Long lists start with
  100 rows, and **Show More** adds the next ones; the filter always searches all of them.
- **Undo Bulk Subscribe** unsubscribes exactly what the last **Subscribe to Listed** run added, keeping failures for
  another try.
- **What Changed?** lists subscribed mods updated since the saved baseline, with each one's changelog, and **Mark All
  Seen** resets the baseline. Mods you subscribe to later join the baseline at the next check.
- **Find Vanished Mods** lists subscribed items that are gone from the Workshop, still with their remembered titles,
  and offers unsubscribing them.
- **Find Replacements** lists your RimWorld subscriptions with known alternatives, with links to the original and its
  suggested replacements. Load your subscriptions first. **Replace** subscribes to the new mod and, only once Steam
  confirms that, unsubscribes from the old one. Required items of the new mod are not subscribed to automatically.
- **Clean Up One by One** reviews your subscriptions to the game of the page, least recently updated first. **Keep**
  (**K**) and **Unsubscribe** (**S**) both move on; **←** goes back, where **Subscribe** takes an unsubscription back.
  Close it whenever you like: **Resume Review** goes on later. Save a snapshot first to be able to restore them all.
- **Save Snapshot** remembers the list under a name. Snapshots can be compared with the current list (new and gone
  items), restored (**Restore Missing** subscribes what is missing), exported as JSON to the clipboard, and deleted.

Bulk subscribing, undoing and restoring stop early when Steam says you are logged out or limits your requests, and after
five requests in a row that got no proper answer. They tell how many items are left; run them again to continue. An item
Steam refuses on its own, such as a removed one, does not stop them.

## Review extras

- **List** (next to Review) starts a review from pasted item IDs or URLs, or from every item of a collection.
  Items you are subscribed to are left out unless you untick that; load your subscriptions once so that all are known.
- **Endless** (a toggle in the unfinished-review prompt, or **Keep Going** on the summary) loads the next pages into
  the review instead of stopping at the queue's end.
- Finishing a review shows a summary: how many you kept, rejected or unsubscribed from, **Copy Kept List**, and **Undo Last Step**, which
  reopens the review at the last item.

## Supported pages

- Workshop browse pages: `steamcommunity.com/workshop/browse/…` and `steamcommunity.com/app/<appid>/workshop/…`
- User workshop lists: `steamcommunity.com/id/<name>/myworkshopfiles/…` and
  `steamcommunity.com/profiles/<steamid>/myworkshopfiles/…`
- Collections: `steamcommunity.com/sharedfiles/filedetails/?id=…` and
  `steamcommunity.com/workshop/filedetails/?id=…`
- Single items, at the same addresses as collections: subscribe, preview, not-interested, private note/tags,
  comparison and RimWorld replacement suggestions, plus the controls of a running review and the list tools when the
  item has required items.

You need to be logged in to Steam Community; logged out, nothing is marked as subscribed.

## Installation

1. Install a userscript manager:
   [Violentmonkey](https://violentmonkey.github.io/) or
   [Tampermonkey](https://www.tampermonkey.net/).
2. Install the script from
   [Greasy Fork](https://greasyfork.org/en/scripts/612551-steam-workshop-helper), or open
   [steam-workshop-helper.user.js](https://raw.githubusercontent.com/Adda0/steam-workshop-helper/HEAD/steam-workshop-helper.user.js)
   directly; the manager offers to install it and checks the same source for updates.

## Development

Source lives in `src/`: `main.js` only wires the modules together, and every feature has modules of its own.
`userscript-meta.txt` holds the userscript metadata. The committed `steam-workshop-helper.user.js` is generated from
these sources with esbuild; reinstall or reload that file after building.

`nix develop` enters a shell with the tooling. The usual commands are:

- `just build`: regenerate the userscript with esbuild
- `just test`: run the Node unit tests
- `just lint`: run Prettier, ESLint and markdownlint
- `just test-browser`: build, then run the browser tests (about half a minute)
- `just check`: build, test, lint, run the browser tests and `nix flake check`
- `just commit "message"`: build, then commit the source and generated bundle together
- `just push`: run all checks, reject uncommitted bundle changes, then run `jj git push`

The browser tests in `test/browser/` run the committed bundle on imitated Steam pages in headless Chromium: every
scenario clicks through a feature and must not raise an error, and separate tests check what the page then shows.
Nothing reaches Steam. For a refactor that must not change behaviour, record both bundles and compare them:
`node test/browser/compare.mjs old.js new.js [scenario...]`. A timer and a request that finish together may swap places
in its log.

`nix fmt` formats the Nix sources. The flake's `bundle` check verifies that the committed userscript is exactly
what the current sources build, and CI runs the full `just check` recipe for pull requests and pushes to `main`.

With direnv installed, `direnv allow` enters that shell automatically when you `cd` here (`.envrc` runs `use flake`).

## License

[GPL-3.0-or-later](LICENSE): GNU General Public License, version 3 or (at your
option) any later version.
