#!/bin/sh
# Replace proto/ with lore-proto/proto from an EpicGames/lore tag.
# Pin the tag kaguya deploys: the gRPC API changes between pre-1.0 releases.
set -eu

if [ $# -ne 1 ]; then
    echo "usage: $0 <EpicGames/lore tag, e.g. v0.15.0>" >&2
    exit 2
fi
tag=$1
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$tag" https://github.com/EpicGames/lore "$work/lore"
commit=$(git -C "$work/lore" rev-parse HEAD)

rm -rf "$root/proto"
cp -R "$work/lore/lore-proto/proto" "$root/proto"
cp "$work/lore/LICENSE" "$root/proto/LICENSE"
printf 'https://github.com/EpicGames/lore %s %s lore-proto/proto\n' "$tag" "$commit" >"$root/proto/UPSTREAM"
