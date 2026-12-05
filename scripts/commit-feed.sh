#!/usr/bin/env bash
# Commits a regenerated feed only when its content (not its timestamps) changed.
#
# Usage: scripts/commit-feed.sh <feed path> <commit message>

set -euo pipefail

file="${1:?usage: commit-feed.sh <feed path> <commit message>}"
message="${2:?usage: commit-feed.sh <feed path> <commit message>}"

if [ ! -f "$file" ]; then
	echo "commit-feed: $file does not exist" >&2
	exit 1
fi

if git diff --quiet -- "$file"; then
	echo "commit-feed: no changes in $file"
	exit 0
fi

# DTSTAMP/LAST-MODIFIED change on every regeneration. If those are the only
# differences, restore the committed file instead of creating churn.
content_diff="$(
	git diff -U0 -- "$file" |
		grep -E '^[+-]' |
		grep -vE '^(\+\+\+|---)' |
		grep -vE '^[+-](DTSTAMP|LAST-MODIFIED):' ||
		true
)"
if [ -z "$content_diff" ]; then
	echo "commit-feed: only timestamps changed in $file; reverting"
	git checkout -- "$file"
	exit 0
fi

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -- "$file"
git commit -m "$message"
git push
