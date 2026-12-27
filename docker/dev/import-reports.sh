#!/bin/sh
# Run as the API user from backend/. Keep the originals and never overwrite a newer report.
set -eu
umask 077
old=storage/app/desk
dir=$DESK_REPORT_DIR
if [ ! -d "$old" ] || [ -L "$old" ] || [ -f "$dir/.imported" ]; then exit 0; fi
for file in "$old"/reports.jsonl "$old"/reports-*.jsonl "$old"/done.jsonl; do
    [ -f "$file" ] && [ ! -L "$file" ] || continue
    target="$dir/$(basename "$file")"
    [ ! -e "$target" ] && [ ! -L "$target" ] || continue
    tmp=$(mktemp "$dir/.report.XXXXXXXX")
    cat "$file" > "$tmp"
    mv -n "$tmp" "$target"
done
touch "$dir/.imported"
