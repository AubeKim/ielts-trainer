#!/usr/bin/env bash
# The personal assets are restored beside the checkout. Nothing is published.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
node -e 'const [m,n]=process.versions.node.split(".").map(Number);if(m<22||m===22&&n<12)throw Error("Node 22.12+ required. Node 24 recommended.")'
node --version
npm --version
test -s public/original.zip || { echo "Original paper missing. Restore the private Git bundle." >&2; exit 1; }
test -s public/daily/modules.json
test -s '../题库/剑桥雅思18-21-个人题库.zip' || { echo "Missing the separate personal bank. Restore the full archive first." >&2; exit 1; }
export TZ=Europe/Paris
npm ci --no-fund --no-audit
npm run validate
npm test
npm run build
node scripts/cloud/check-offline.mjs
