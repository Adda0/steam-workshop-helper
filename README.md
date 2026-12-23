# Steam Workshop Helper

A userscript that hides Steam Workshop items you are already subscribed to, so
browsing shows only what is new to you.

A small panel in the bottom-left corner toggles hiding on and off and shows how
many of the items on the page you are subscribed to (`3/30 subscribed`). The
setting is remembered across pages. Items you subscribe to while hiding is on
disappear right away.

## Supported pages

- Workshop browse pages: `steamcommunity.com/workshop/browse/…` and
  `steamcommunity.com/app/<appid>/workshop/…`
- User workshop lists: `steamcommunity.com/id/<name>/myworkshopfiles/…` and
  `steamcommunity.com/profiles/<steamid>/myworkshopfiles/…`
- Collections: `steamcommunity.com/sharedfiles/filedetails/?id=…` and
  `steamcommunity.com/workshop/filedetails/?id=…` (the panel stays hidden on
  single item pages)

You need to be logged in to Steam Community; logged out, nothing is marked as
subscribed.

## Installation

1. Install a userscript manager:
   [Violentmonkey](https://violentmonkey.github.io/) or
   [Tampermonkey](https://www.tampermonkey.net/).
2. Open
   [steam-workshop-helper.user.js](https://raw.githubusercontent.com/Adda0/steam-workshop-helper/HEAD/steam-workshop-helper.user.js);
   the manager offers to install it. It checks the same URL for updates.

## License

[GPL-3.0-or-later](LICENSE): GNU General Public License, version 3 or (at your
option) any later version.
