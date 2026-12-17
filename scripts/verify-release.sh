#!/usr/bin/env bash
# Verify a published GitHub Release for a tag.
#
# Checks that the release exists and is not a draft, that it has the six
# versioned binaries plus SHA256SUMS, and that every checksum matches the
# downloaded asset.
#
# Usage: scripts/verify-release.sh [TAG]
#   TAG defaults to v$(package.json version).
#   GITHUB_REPOSITORY overrides the default repository (ribaudequin/clavis).
set -euo pipefail

REPO="${GITHUB_REPOSITORY:-ribaudequin/clavis}"

fail() {
  echo "verify-release: FAIL — $*" >&2
  exit 1
}

case "${1:-}" in
  -h|--help)
    echo "Usage: scripts/verify-release.sh [TAG]"
    echo "Verifies the published GitHub Release for TAG (default: v\$(package.json version))."
    exit 0
    ;;
esac

if [ "$#" -gt 1 ]; then
  fail "expected at most one argument (TAG), got $#"
fi

command -v gh >/dev/null 2>&1 || fail "gh CLI is required"
command -v sha256sum >/dev/null 2>&1 || fail "sha256sum is required"

TAG="${1:-v$(node -p 'require("./package.json").version')}"
VERSION="${TAG#v}"
if [[ "$TAG" != v* || -z "$VERSION" ]]; then
  fail "tag '$TAG' must start with 'v' (for example v1.3.10)"
fi

echo "verify-release: checking $REPO release $TAG"

if ! DRAFT=$(gh release view "$TAG" --repo "$REPO" --json isDraft --jq '.isDraft' 2>/dev/null); then
  fail "tag '$TAG' has no published GitHub Release in $REPO"
fi
if [ "$DRAFT" = "true" ]; then
  fail "release '$TAG' is still a draft"
fi

ASSETS=$(gh release view "$TAG" --repo "$REPO" --json assets --jq '.assets[].name' 2>/dev/null) ||
  fail "could not list assets for release '$TAG'"

has_asset() {
  printf '%s\n' "$ASSETS" | grep -Fxq "$1"
}

has_asset "SHA256SUMS" || fail "release '$TAG' has no SHA256SUMS asset"

for ext in deb AppImage dmg exe zip nupkg; do
  matches=$(printf '%s\n' "$ASSETS" | grep -E "\.${ext}$" || true)
  count=$(printf '%s\n' "$matches" | grep -c '^' || true)
  if [ "$count" -ne 1 ]; then
    fail "expected exactly one .${ext} asset in release '$TAG', found $count"
  fi
  case "$matches" in
    *"$VERSION"*) ;;
    *) fail "asset '$matches' does not carry version $VERSION" ;;
  esac
done

ASSET_COUNT=$(printf '%s\n' "$ASSETS" | grep -c '^' || true)
if [ "$ASSET_COUNT" -ne 7 ]; then
  fail "expected 7 assets (6 binaries + SHA256SUMS) in release '$TAG', found $ASSET_COUNT"
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

gh release download "$TAG" --repo "$REPO" --dir "$TMP" >/dev/null ||
  fail "could not download assets for release '$TAG'"

[ -f "$TMP/SHA256SUMS" ] || fail "downloaded release '$TAG' has no SHA256SUMS file"

# SHA256SUMS must list exactly the six binary asset names (GitHub rewrites
# spaces to dots in asset names, so this also catches a mismatch between the
# published names and the checksum lines).
BINARIES=$(printf '%s\n' "$ASSETS" | grep -Ev '^SHA256SUMS$' | sort)
LISTED=$(awk '{sub(/^\*/, "", $2); print $2}' "$TMP/SHA256SUMS" | sort)
if [ "$BINARIES" != "$LISTED" ]; then
  fail "SHA256SUMS does not list exactly the published binary assets"
fi

LISTED_COUNT=$(grep -c '^' "$TMP/SHA256SUMS" || true)
if [ "$LISTED_COUNT" -ne 6 ]; then
  fail "SHA256SUMS has $LISTED_COUNT entries, expected 6"
fi

(cd "$TMP" && sha256sum -c SHA256SUMS) || fail "checksum verification failed for '$TAG'"

echo "verify-release: OK — $TAG has 6 binaries + SHA256SUMS, all checksums match"
