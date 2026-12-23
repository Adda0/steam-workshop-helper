{
  description = "Steam Workshop Helper userscript";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-parts.url = "github:hercules-ci/flake-parts";
  };

  outputs =
    inputs@{ flake-parts, ... }:
    flake-parts.lib.mkFlake { inherit inputs; } {
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];

      perSystem =
        { pkgs, ... }:
        {
          # Bare nixfmt reads stdin; the treefmt wrapper formats the whole tree.
          formatter = pkgs.nixfmt-tree;

          checks = {
            unit =
              pkgs.runCommand "steam-workshop-helper-unit-tests"
                {
                  nativeBuildInputs = [ pkgs.nodejs ];
                  src = inputs.self;
                }
                ''
                  cp -r $src/src $src/test .
                  cp $src/package.json .
                  node --test test/*.test.js
                  touch $out
                '';

            bundle =
              pkgs.runCommand "steam-workshop-helper-bundle-check"
                {
                  nativeBuildInputs = [
                    pkgs.nodejs
                    pkgs.esbuild
                  ];
                  src = inputs.self;
                }
                ''
                  cp -r $src/src .
                  cp $src/build.mjs $src/package.json .
                  node build.mjs
                  cmp steam-workshop-helper.user.js $src/steam-workshop-helper.user.js
                  touch $out
                '';
          };

          devShells.default = pkgs.mkShell {
            packages = with pkgs; [
              nixfmt
              markdownlint-cli2
              nodejs
              esbuild
              just
              prettier
              eslint
              chromium
            ];
          };
        };
    };
}
