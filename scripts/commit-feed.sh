#!/usr/bin/env bash
# Commits a regenerated feed (and any auxiliary files) only when content, rather
# than timestamps, changed.
#
# Usage: scripts/commit-feed.sh <feed path> <commit message> [extra path ...]

set -euo pipefail

file="${1:?usage: commit-feed.sh <feed path> <commit message> [extra path ...]}"
message="${2:?usage: commit-feed.sh <feed path> <commit message> [extra path ...]}"
shift 2
paths=("$file" "$@")

for path in "${paths[@]}"; do
	if [ ! -e "$path" ]; then
		echo "commit-feed: $path does not exist" >&2
		exit 1
	fi
done

if git diff --quiet -- "${paths[@]}"; then
	echo "commit-feed: no changes in ${paths[*]}"
	exit 0
fi

# DTSTAMP/LAST-MODIFIED change on every regeneration. If those are the only
# differences, restore the committed files instead of creating churn.
content_diff="$(
	git diff -U0 -- "${paths[@]}" |
		grep -E '^[+-]' |
		grep -vE '^(\+\+\+|---)' |
		grep -vE '^[+-](DTSTAMP|LAST-MODIFIED):' ||
		true
)"
if [ -z "$content_diff" ]; then
	echo "commit-feed: only timestamps changed in ${paths[*]}; reverting"
	git checkout -- "${paths[@]}"
	exit 0
fi

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -- "${paths[@]}"
git commit -m "$message"
git push
