# GitLine 0.1.6

## What's fixed

- Correct attribution for newly pasted blocks separated by committed lines; previously they were misattributed to a nearby old commit.
- Correct attribution when an earlier commit reappears after another commit, so later lines no longer inherit the previous commit's info.
- Use `git blame --line-porcelain` so each line carries its own author, time, and commit message, and is attributed independently. Lines no longer inherit the preceding line's commit, and no lines are prefilled from group counts.

## Validation

- `npm test`: parser regression tests plus real Git repository integration tests (repeated uncommitted blocks interleaved with commits, repeated commits, whitespace handling).
- `npm run build`: TypeScript checks and production bundle passed.
- Real note check: 0 of 34 lines misattributed.

## Installation

Place `main.js`, `manifest.json`, and `styles.css` in the plugin directory, then reload the plugin (toggle GitLine off and on in Settings, or restart Obsidian).
