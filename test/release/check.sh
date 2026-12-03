#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
reference=$(cd "${1:?Pass the path to a local clone of Aspose.Imaging.Foss}" && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT

cd "$root"
npm pack --pack-destination "$work" --silent
consumer="$work/consumer"
mkdir -p "$consumer/test/reference"
cp test/*.mjs "$consumer/test/"
cp -R test/fixtures "$consumer/test/"
cp test/reference/{check.sh,Oracle.csproj,Program.cs,compare.mjs} "$consumer/test/reference/"
cp test/release/public-api.mts "$consumer/"

cd "$consumer"
echo '{"name":"imaging-package-consumer","private":true,"type":"module"}' > package.json
npm install --ignore-scripts --no-audit --no-fund "$work"/*.tgz

"$root/node_modules/.bin/tsc" --noEmit --strict --module NodeNext --target ES2022 --lib ES2022 public-api.mts
node --test test/*.test.mjs
bash test/reference/check.sh "$reference"
