const { execFileSync } = require("node:child_process");
const path = require("node:path");

// Nx writes dist/apps/meerkat/package.json before esbuild runs, then fails to
// prune the lockfile for npm: alias specifiers such as @jsr packages. Rewrite
// the lockfile from that package.json so `npm ci` in the Docker and Snap
// images installs the external ESM dependencies.
const outputDir = path.resolve(__dirname, "../../dist/apps/meerkat");

module.exports = {
    minify: false,
    packages: "external",
    keepNames: true,
    sourcemap: true,
    banner: {
        js: "#!/bin/env node",
    },
    footer: {
        js: "// Minified Meerkat DSA Javascript Source - Copyright (c) Wildboar Software 2025 - MIT License",
    },
    plugins: [
        {
            name: "refresh-package-lock",
            setup(build) {
                build.onEnd((result) => {
                    if (result.errors && result.errors.length > 0) {
                        return;
                    }
                    execFileSync(
                        "npm",
                        [
                            "install",
                            "--package-lock-only",
                            "--ignore-scripts",
                            "--no-audit",
                            "--no-fund",
                        ],
                        {
                            cwd: outputDir,
                            stdio: "inherit",
                        },
                    );
                });
            },
        },
    ],
};
