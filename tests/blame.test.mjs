import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

// Load the production Git code in memory without generating test build files.
const bundle = buildSync({
  entryPoints: [fileURLToPath(new URL("../src/git/blame.ts", import.meta.url))],
  bundle: true,
  platform: "node",
  format: "cjs",
  write: false,
});
const loaded = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(
  createRequire(import.meta.url), loaded, loaded.exports,
);
const { blameFile, parsePorcelain } = loaded.exports;

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);

function record(sha, line, author, message, content = "text", groupSize) {
  return [
    `${sha} ${line} ${line}${groupSize === undefined ? "" : ` ${groupSize}`}`,
    `author ${author}`,
    "author-time 1794910620",
    `summary ${message}`,
    "filename note.md",
    `\t${content}`,
  ].join("\n") + "\n";
}

function createRepo(t) {
  const prefix = join(tmpdir(), "gitline-blame-test-");
  const repo = mkdtempSync(prefix);
  t.after(() => {
    // Remove only this test's freshly created directory after Git calls finish.
    assert.ok(repo.startsWith(prefix));
    rmSync(repo, { recursive: true, force: true });
  });
  const git = (...args) => execFileSync("git", args, {
    cwd: repo,
    encoding: "utf8",
    windowsHide: true,
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
    },
  }).trim();
  git("init", "--quiet");
  git("config", "user.name", "Test Author");
  git("config", "user.email", "gitline-test@example.invalid");
  git("config", "core.autocrlf", "false");
  git("config", "commit.gpgsign", "false");
  const path = join(repo, "note.md");
  const write = (text) => writeFileSync(path, text, "utf8");
  const commit = (message) => {
    git("add", "--", "note.md");
    git("commit", "--quiet", "-m", message);
    return git("rev-parse", "HEAD");
  };
  return { path, write, commit };
}

test("each line retains its own metadata when commits recur", () => {
  const result = parsePorcelain(
    record(SHA_A, 1, "Alice", "first commit") +
    record(SHA_B, 2, "Bob", "second commit") +
    record(SHA_A, 3, "Alice", "first commit"),
  );
  assert.deepEqual([...result.values()].map(({ sha, author, message }) =>
    ({ sha, author, message })), [
    { sha: SHA_A, author: "Alice", message: "first commit" },
    { sha: SHA_B, author: "Bob", message: "second commit" },
    { sha: SHA_A, author: "Alice", message: "first commit" },
  ]);
});

test("a group count does not create entries without corresponding content", () => {
  const result = parsePorcelain(record(SHA_A, 1, "Alice", "commit", "text", 3));
  assert.deepEqual([...result.keys()], [1]);
});

test("missing metadata cannot inherit the preceding commit", () => {
  const result = parsePorcelain(
    record(SHA_A, 1, "Alice", "committed") +
    `${"0".repeat(40)} 2 2 1\n\tnewly pasted text\n`,
  );
  assert.equal(result.has(2), false);
});

test("blank and indented content preserve line numbering", () => {
  const result = parsePorcelain(
    record(SHA_A, 1, "Alice", "commit", "", 2) +
    record(SHA_A, 2, "Alice", "commit", "\tindented"),
  );
  assert.deepEqual([...result.keys()], [1, 2]);
  assert.equal(result.get(2).sha, SHA_A);
});

test("real Git keeps repeated pasted blocks uncommitted between old commits", async (t) => {
  const repo = createRepo(t);
  repo.write("# heading\nold before insert\nold middle\nold last\n");
  const first = repo.commit("first baseline");
  repo.write("# heading\nold before insert\nchanged in second commit\nold last\n");
  const second = repo.commit("second baseline");
  repo.write("new first block\n# heading\nold before insert\nchanged in second commit\n#!/usr/bin/env python3\nold last\n");

  const result = await blameFile(repo.path, { ignoreWhitespace: false });
  assert.ok(result);
  assert.equal(result.size, 6);
  assert.deepEqual([...result.values()].map((info) => info.sha), [
    "0".repeat(40), first, first, second, "0".repeat(40), first,
  ]);
  assert.equal(result.get(5).uncommitted, true);
  assert.equal(result.get(5).author, "Not Committed Yet");
  assert.equal(result.get(4).message, "second baseline");
  assert.equal(result.get(6).message, "first baseline");
});

test("ignoreWhitespace preserves the configured Git blame behavior", async (t) => {
  const repo = createRepo(t);
  repo.write("hello world\n");
  const committed = repo.commit("baseline");
  repo.write("hello  world\n");

  const strict = await blameFile(repo.path, { ignoreWhitespace: false });
  const ignored = await blameFile(repo.path, { ignoreWhitespace: true });
  assert.equal(strict.get(1).uncommitted, true);
  assert.equal(ignored.get(1).sha, committed);
  assert.equal(ignored.get(1).uncommitted, false);
});
