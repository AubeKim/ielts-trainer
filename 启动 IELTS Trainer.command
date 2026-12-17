#!/bin/zsh
set -e
cd -- "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if ! command -v node > /dev/null; then
  print "请安装 Node.js 22.12 以上版本，再次打开此脚本。"
  read -k 1
  exit 1
fi
exec node scripts/serve.mjs --open
