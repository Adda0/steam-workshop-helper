# Steam Workshop Helper

A userscript that hides Steam Workshop items you are already subscribed to, so browsing shows only what is new to you.

A small panel in the bottom-left corner offers these actions:

- **Hide / Show Subscribed Items** toggles hiding items you are subscribed to. The setting is remembered across pages,
  and items you subscribe to while hiding is on disappear right away. The panel shows how many items on the page you are
  subscribed to (`3/30 subscribed`).
- **Open Listed Items (N)** opens the `N` items currently shown on the page in new tabs - or, while hiding is on, only
  the unsubscribed ones. Your browser may need you to allow multiple pop-ups for the site.
- **Copy Listed … (N)** copies the same `N` items to the clipboard instead of opening them. The drop-down next to it
  picks the format, remembered across pages:
  - **IDs** / **URLs**: one workshop ID or item URL per line. Tick **Titles** to add each item's title after a tab, so
    a paste into a spreadsheet gives two columns.
  - **IDs, comma** / **IDs, semicolon**: all IDs on one line, e.g. for game server configs.
  - **steamcmd**: one `workshop_download_item <appid> <id>` line per item.

## Supported pages

- Workshop browse pages: `steamcommunity.com/workshop/browse/…` and `steamcommunity.com/app/<appid>/workshop/…`
- User workshop lists: `steamcommunity.com/id/<name>/myworkshopfiles/…` and
  `steamcommunity.com/profiles/<steamid>/myworkshopfiles/…`
- Collections: `steamcommunity.com/sharedfiles/filedetails/?id=…` and
  `steamcommunity.com/workshop/filedetails/?id=…` (the panel stays hidden on single item pages)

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

`nix develop` enters a shell with the tooling:

- formatting and linting: `nixfmt` (also wired up as `nix fmt`)
- With direnv installed, `direnv allow` enters that shell automatically when you `cd` here (`.envrc` runs `use flake`).

## License

[GPL-3.0-or-later](LICENSE): GNU General Public License, version 3 or (at your
option) any later version.
