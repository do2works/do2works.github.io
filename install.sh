#!/bin/sh
set -eu
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) target=macos-arm64 ;;
  Darwin-x86_64) target=macos-x64 ;;
  Linux-aarch64|Linux-arm64) target=linux-arm64 ;;
  Linux-x86_64) target=linux-x64 ;;
  *) echo "不支持此系统或架构" >&2; exit 1 ;;
esac
if [ "$(uname -s)" = Linux ] && ldd --version 2>&1 | grep -qi musl; then target="$target-musl"; fi
case "$target" in
  macos-arm64) file='do2-macos-arm64-0.1.0.tgz'; sha='4c4be9a377ed42d31af05ec1d246e9da74e5df7c4a4c3b8d121217d0ffd9e1f9' ;;
  *) echo "本次发行不包含 $target" >&2; exit 1 ;;
esac

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
trap 'exit 1' HUP INT TERM
base=${DO2_DOWNLOAD_URL-'https://github.com/do2works/releases/releases/download/v0.1.0'}
if [ -n "$base" ]; then
  curl --proto '=https' --proto-redir '=https' -fsSL "${base%/}/$file" -o "$tmp/$file"
else
  cp "$(dirname "$0")/$file" "$tmp/$file"
fi
(
  cd "$tmp"
  if command -v sha256sum >/dev/null 2>&1; then
    printf '%s  %s\n' "$sha" "$file" | sha256sum -c -
  else
    printf '%s  %s\n' "$sha" "$file" | shasum -a 256 -c -
  fi
  tar -xzf "$file" package/bin/do2
)
"$tmp/package/bin/do2" install "$@"
