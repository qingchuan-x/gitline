import type { BlameLine, BlameResult } from "../types";
import { getRepoRoot, runGit } from "./gitRunner";
import { relative, sep } from "node:path";

export interface BlameOptions {
  ignoreWhitespace: boolean;
}

const UNCOMMITTED_SHA = /^0+$/;
const LINE_HEADER = /^([0-9a-f]{40}|[0-9a-f]{64}) \d+ ([1-9]\d*)(?: \d+)?$/;

/**
 * 对单个文件执行 git blame --line-porcelain，返回 行号(1-based) -> BlameLine。
 * 每行都携带完整元数据，避免重复出现的提交或未提交块沿用其他行的归属。
 * 文件不在仓库 / git 报错 → null。
 */
export async function blameFile(absFilePath: string, opts: BlameOptions): Promise<BlameResult | null> {
  const repoRoot = await getRepoRoot(absFilePath);
  if (!repoRoot) return null;

  const rel = relative(repoRoot, absFilePath).split(sep).join("/");
  const args: string[] = ["blame", "--line-porcelain", "--encoding=UTF-8"];
  if (opts.ignoreWhitespace) args.push("-w");
  args.push("--", rel);

  let out: string;
  try {
    out = await runGit(args, repoRoot);
  } catch {
    return null;
  }
  return parsePorcelain(out);
}

/**
 * 解析 --line-porcelain 输出：每个 header、元数据和内容行对应一个独立结果。
 * header 的组行数不用于预填其他行；缺少元数据的记录也不继承上一行的提交。
 */
export function parsePorcelain(output: string): BlameResult {
  const result: BlameResult = new Map<number, BlameLine>();
  const lines = output.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const header = LINE_HEADER.exec(lines[i]);
    if (!header) continue;
    const sha = header[1];
    const finalLine = Number(header[2]);
    const info: BlameLine = {
      sha,
      author: "",
      time: 0,
      message: "",
      fileName: "",
      uncommitted: UNCOMMITTED_SHA.test(sha),
    };
    let hasAuthor = false;

    while (++i < lines.length) {
      const meta = lines[i];
      if (meta.startsWith("\t")) {
        if (hasAuthor) result.set(finalLine, info);
        break;
      }
      if (LINE_HEADER.test(meta)) {
        // 不完整记录不能吞掉下一条 header。
        i--;
        break;
      }
      if (meta.startsWith("author ")) {
        info.author = meta.slice(7);
        hasAuthor = true;
      } else if (meta.startsWith("author-time ")) {
        info.time = parseInt(meta.slice(12), 10) || 0;
      } else if (meta.startsWith("summary ")) {
        info.message = meta.slice(8);
      } else if (meta.startsWith("filename ")) {
        info.fileName = meta.slice(9);
      }
    }
  }

  return result;
}
