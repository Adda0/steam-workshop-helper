# Agent instructions

## Generated userscript

Edit sources under `src/`; never hand-edit `steam-workshop-helper.user.js`. After changing the sources, run
`just build` and commit the regenerated bundle together with the source changes, so every commit is buildable and
bisectable. `just commit "message"` builds before running `jj commit`. If the source changes are already committed and
rebuilding changes the bundle, make a separate bundle commit before pushing.

Before pushing, run `just check`, which builds, runs the unit tests, linters and browser tests, and finishes with
`nix flake check`.
`just push` runs the same checks, refuses to push if the bundle has uncommitted changes, then runs `jj git push`.
Do not push if any check fails. The flake's `bundle` check rebuilds the userscript from the committed sources and
verifies that it exactly matches the committed bundle.

## Source modules

`src/main.js` only wires the modules together; put features in modules of their own.

- A module owns its state: others may read its exported `let`s, and change them through its functions.
- Imports never form a cycle. The filter pass, the preview and the panel import the features; a feature reaches back up
  to them through `src/hooks.js`, which `main.js` fills in.
- Remembered choices live in `src/settings.js`: add an entry there and use `saveSetting()`.
- `src/panel.js` and `src/rail.js` build the panel's controls into `ui` (`src/panel-parts.js`), and
  `src/panel-updates.js` redraws them from the state.
- Keep decisions apart from the code that renders them, so that tests need no DOM. Tests of modules that read stored
  values or the page address import `test/userscript-stub.js` first.
- `test/browser/scenarios.mjs` clicks through every feature in Chromium: add the steps of a new one there, and check
  what the page shows in `test/browser/userscript.test.js`.
