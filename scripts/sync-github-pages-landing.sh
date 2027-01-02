#!/usr/bin/env bash
set -euo pipefail

pages_dir="${1:?Usage: sync-github-pages-landing.sh <gh-pages-directory>}"
mkdir -p "$pages_dir/assets"

cp public/landing/index.html "$pages_dir/index.html"
node scripts/render-landing-docs.js "$pages_dir/getting-started.html"
cp public/favicon.ico "$pages_dir/assets/favicon.ico"
cp public/images/logos/logo-white.png "$pages_dir/assets/"
cp public/images/dashboard.png public/images/global-search.png public/images/composition-resources.png "$pages_dir/assets/"
