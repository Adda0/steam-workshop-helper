# Agent instructions

## Generated userscript

Edit sources under `src/`; never hand-edit `steam-workshop-helper.user.js`. After changing the sources, run
`npm run build` and commit the regenerated bundle together with the source changes, so every commit is buildable and
bisectable. If the source changes are already committed and rebuilding changes the bundle, make a separate bundle
commit before pushing.

Before pushing, run:

```sh
npm test
npm run build
nix flake check
```

Do not push if the build produces uncommitted bundle changes or if any check fails. The flake's `bundle` check rebuilds
the userscript from the committed sources and verifies that it exactly matches the committed bundle.
