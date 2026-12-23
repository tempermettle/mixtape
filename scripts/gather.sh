# Copies the files the page needs into a folder, ready to put online.
#   sh scripts/gather.sh <folder>
set -e
cd "$(dirname "$0")/.."
mkdir -p "$1"
cp -R index.html tracks.json assets css fonts img js og s "$1"/
