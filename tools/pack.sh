#!/usr/bin/env bash
# Builds, signs and packs Vial: bash tools/pack.sh VERSION FOLDER [DEV_JSON]
#
# What to publish ends up in FOLDER/release. With DEV_JSON, which says what build it is, it is a dev build:
# see win/identity.blood.
#
# Needs blood, python (with Pillow) and vpk, and the script that signs files:
#   git config vial.sign C:/path/to/sign-files.ps1
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
version="${1:?which version?}"
work="${2:?into which folder?}"

sign="$(git config --get vial.sign)" || { echo "Say what signs files: git config vial.sign PATH" >&2; exit 1; }
sign() { powershell -NoProfile -ExecutionPolicy Bypass -File "$sign" -NoCache -Path "$@"; }

[[ ! -e "$work" ]] || { echo "$work is already there." >&2; exit 1; }
mkdir -p "$work/app" "$work/plugin" "$work/packed"
[[ -z "${3:-}" ]] || cp -- "$3" "$work/app/dev.json"

build() { blood build "$1.main" -o "$2" --release; python tools/finish.py "$2" "$3" "$version"; }
build recorder "$work/app/Vial.exe" "Vial"
build library "$work/app/VialLibrary.exe" "Vial"
build streamdeck "$work/plugin/VialDeck.exe" "Vial for Stream Deck"

# Blood programs need Microsoft's C runtime, which a fresh Windows does not have.
runtime=("/c/Program Files (x86)/Microsoft Visual Studio/"*/*/VC/Redist/MSVC/*/x64/*CRT/vcruntime140.dll)
cp -- "${runtime[-1]}" "$work/app/"
cp -- "${runtime[-1]}" "$work/plugin/"
cp -- THIRD-PARTY-NOTICES.txt "$work/app/"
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
