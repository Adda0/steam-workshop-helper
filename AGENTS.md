# Agent instructions

## Generated userscript

Edit sources under `src/`; never hand-edit `steam-workshop-helper.user.js`. After changing the sources, run
`just build` and commit the regenerated bundle together with the source changes, so every commit is buildable and
bisectable. `just commit "message"` builds before running `jj commit`. If the source changes are already committed and
rebuilding changes the bundle, make a separate bundle commit before pushing.

Before pushing, run `just check`, which builds, runs the unit tests and linters, and finishes with `nix flake check`.
`just push` runs the same checks, refuses to push if the bundle has uncommitted changes, then runs `jj git push`.
Do not push if any check fails. The flake's `bundle` check rebuilds the userscript from the committed sources and
verifies that it exactly matches the committed bundle.
