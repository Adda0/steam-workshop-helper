default: check

build:
    node build.mjs

test:
    npm test

lint:
    prettier --check .
    eslint .
    markdownlint-cli2 README.md AGENTS.md

test-browser: build
    npm run test:browser

check: build test lint test-browser
    nix flake check

commit message: build
    jj commit --message "{{message}}"

push: check
    @if test -n "$(jj diff --name-only -- steam-workshop-helper.user.js)"; then \
        echo 'Bundle changed; commit it with `just commit "..."` before pushing.' >&2; \
        exit 1; \
    fi
    jj git push
