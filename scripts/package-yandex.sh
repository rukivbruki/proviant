#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "$0")/.." && pwd)
staging_dir=$(mktemp -d)
trap 'rm -rf "$staging_dir"' EXIT
cp "$project_root/src/cloud-function.cjs" "$staging_dir/index.js"
cp "$project_root/dist/server/index.js" "$staging_dir/proviant.mjs"
(cd "$staging_dir" && zip -q bundle.zip index.js proviant.mjs)
mv "$staging_dir/bundle.zip" "$project_root/dist/proviant-yandex.zip"
