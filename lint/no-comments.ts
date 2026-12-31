import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, extname, relative } from "node:path";

type Rule = (text: string) => number[];

const lineOf = (text: string, at: number) => text.slice(0, at).split("\n").length;

const isIdentifierCharacter = (character: string | undefined) => character !== undefined && /\w/.test(character);

function rawStringHashes(text: string, quote: number) {
  let start = quote;
  while (text[start - 1] === "#") start--;
  if (text[start - 1] !== "r") return -1;
  const prefix = text[start - 2] === "b" ? start - 2 : start - 1;
  return isIdentifierCharacter(text[prefix - 1]) ? -1 : quote - start;
}

const bloodComments: Rule = (text) => {
  const lines: number[] = [];
  let at = 0;
  while (at < text.length) {
    const character = text[at];
    if (character === "/" && (text[at + 1] === "/" || text[at + 1] === "*")) {
      lines.push(lineOf(text, at));
      const end = text.indexOf("\n", at);
      at = end < 0 ? text.length : end;
    } else if (character === '"') {
      const hashes = rawStringHashes(text, at);
      if (hashes >= 0) {
        const end = text.indexOf('"' + "#".repeat(hashes), at + 1);
        at = end < 0 ? text.length : end + 1 + hashes;
      } else {
        at++;
        while (at < text.length && text[at] !== '"') at += text[at] === "\\" ? 2 : 1;
        at++;
      }
    } else if (character === "'" && text[at + 1] === "\\") {
      at = text.indexOf("'", at + 3) + 1 || text.length;
    } else if (character === "'" && text[at + 2] === "'") {
      at += 3;
    } else {
      at++;
    }
  }
  return lines;
};

const hashComments: Rule = (text) =>
  text
    .split("\n")
    .map((line, index) => (index === 0 && line.startsWith("#!") ? "" : line))
    .flatMap((line, index) => (/(^|\s)#/.test(line) ? [index + 1] : []));

const htmlComments: Rule = (text) => [...text.matchAll(/<!--/g)].map((match) => lineOf(text, match.index));

const strictJson: Rule = (text) => {
  try {
    JSON.parse(text);
    return [];
  } catch {
    return [1];
  }
};

const noCommentSyntax: Rule = () => [];

const lintedByEslint = new Set([".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx"]);

const rulesByExtension: Record<string, Rule> = {
  ".blood": bloodComments,
  ".json": strictJson,
  ".yml": hashComments,
  ".yaml": hashComments,
  ".sh": hashComments,
  ".md": htmlComments,
  ".mp4": noCommentSyntax,
  ".webm": noCommentSyntax,
  ".png": noCommentSyntax,
  ".mp3": noCommentSyntax,
  ".wav": noCommentSyntax,
};

const rulesByName: Record<string, Rule> = {
  ".gitignore": hashComments,
  "pre-commit": hashComments,
  LICENSE: noCommentSyntax,
};

const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\0")
  .filter((file) => file && existsSync(file));

const files = [...new Set(listed.map((file) => relative(process.cwd(), realpathSync(file))))].filter(
  (file) => statSync(file).isFile() && !lintedByEslint.has(extname(file)),
);

const problems: string[] = [];
for (const file of files) {
  const rule = rulesByName[basename(file)] ?? rulesByExtension[extname(file)];
  if (!rule) {
    problems.push(`${file}: no comment rule for this kind of file; add one to lint/no-comments.ts`);
    continue;
  }
  for (const line of rule(readFileSync(file, "utf8"))) problems.push(`${file}:${line}: comments are not allowed`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
