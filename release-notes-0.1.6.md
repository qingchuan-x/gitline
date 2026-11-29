## GitLine 0.1.6

### What's fixed
- Correct attribution for newly pasted blocks separated by committed lines.
- Correct attribution when an earlier commit reappears after another commit.
- Read each line's complete Git metadata with `--line-porcelain`; stop inheriting the preceding line's commit or pre-filling lines from group counts.

### Validation
- `npm test`: parser regressions and real Git repositories with repeated uncommitted blocks, multiple commits, and whitespace handling.
- `npm run build`: TypeScript checks and production bundle.

### Files
- Install `main.js`, `manifest.json`, and `styles.css` in the GitLine plugin directory, then reload the plugin.
