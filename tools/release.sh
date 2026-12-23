#!/usr/bin/env bash
# Builds, signs and publishes a release of Vial. There is one track: every installed copy offers
# the newest release here as an update.
#
#   bash tools/release.sh                    the next version, published on GitHub
#   bash tools/release.sh --pack VERSION     only packs into dist/VERSION, for trying out
#
# Needs blood, python (with Pillow), vpk and gh, and the script that signs files:
#   git config vial.sign C:/path/to/sign-files.ps1
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

sign="$(git config --get vial.sign)" || { echo "Say what signs files: git config vial.sign PATH" >&2; exit 1; }
sign() { powershell -NoProfile -ExecutionPolicy Bypass -File "$sign" -NoCache -Path "$@"; }

publish=yes
if [[ "${1:-}" == --pack ]]; then
  publish=no
  version="${2:?which version?}"
else
  [[ -z "$(git status --porcelain)" ]] || { echo "Commit everything first." >&2; exit 1; }
  [[ "$(git branch --show-current)" == main ]] || { echo "Releases come from main." >&2; exit 1; }
  git fetch --quiet --tags origin
  git merge-base --is-ancestor origin/main HEAD || { echo "origin/main has commits that are not here. Pull first." >&2; exit 1; }
  last="$(git tag --list 'v0.1.*' --sort=-v:refname | head -n 1)"
  version="0.1.$(( ${last##*.} + 1 ))"
  blood test clip && blood test win && blood test recorder && blood test library && blood test streamdeck
fi

work="dist/$version"
[[ ! -e "$work" ]] || { echo "$work is already there." >&2; exit 1; }
mkdir -p "$work/app" "$work/plugin" "$work/packed"

build() { blood build "$1.main" -o "$2" --release; python tools/finish.py "$2" "$3" "$version"; }
build recorder "$work/app/Vial.exe" "Vial"
build library "$work/app/VialLibrary.exe" "Vial"
build streamdeck "$work/plugin/VialDeck.exe" "Vial for Stream Deck"

# Blood programs need Microsoft's C runtime, which a fresh Windows does not have.
runtime=("/c/Program Files (x86)/Microsoft Visual Studio/"*/*/VC/Redist/MSVC/*/x64/*CRT/vcruntime140.dll)
cp -- "${runtime[-1]}" "$work/app/"
cp -- "${runtime[-1]}" "$work/plugin/"
sign "$work/plugin/VialDeck.exe"
python tools/plugin.py "$work/plugin" "$version" "$work/app/Vial.streamDeckPlugin"

# vpk signs our programs, its updater and the installer as it makes them.
vpk pack -u Vial -v "$version" -p "$work/app" -e Vial.exe --packTitle Vial --packAuthors bentsignal \
  -i assets/vial.ico -c win -r win-x64 -o "$work/packed" --delta None --noPortable --skipVeloAppCheck \
  --shortcuts StartMenuRoot \
  --signTemplate "powershell -NoProfile -ExecutionPolicy Bypass -File \"$sign\" -NoCache -Path {{file}}"

out="$work/release"
mkdir -p "$out"
cp -- "$work"/packed/*Setup.exe "$out/Vial-Setup.exe"
cp -- "$work"/packed/*-full.nupkg "$work/packed/releases.win.json" "$out/"
powershell -NoProfile -Command "if ((Get-AuthenticodeSignature -LiteralPath '$out/Vial-Setup.exe').Status -ne 'Valid') { exit 1 }" \
  || { echo "The installer is not signed." >&2; exit 1; }
ls -l "$out"

if [[ $publish == yes ]]; then
  git tag "v$version"
  git push --quiet origin main "v$version"
  # The installed copies read "latest", so the release appears only once every file is there.
  gh release create "v$version" "$out"/* --draft --verify-tag --title "Vial $version" --generate-notes
  gh release edit "v$version" --draft=false --latest
fi
