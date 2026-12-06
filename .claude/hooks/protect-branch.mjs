// PreToolUse hook: main と develop にいる状態の git commit と git push を止める。
// 権限設定はコマンドの文字列しか見られないため、今いるブランチの判定をここで補う。
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const PROTECTED = ["main", "develop"];

// `git -C dir commit` や `git -c key=value push` のような、全体オプション付きの形も対象にする。
const GIT_WRITE =
    /\bgit(?:\.exe)?(?:\s+-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|\s+--[\w-]+(?:=\S+)?)*\s+(?:commit|push)(?![\w-])/;

// マージ後の後片付けは develop で行うため、単独のリモートブランチ削除は通す。
const REMOTE_DELETE = /^\s*git\s+push\s+[\w.-]+\s+(?:--delete|-d)\s+([\w./-]+)\s*$/;

let input;
try {
    input = JSON.parse(readFileSync(0, "utf8"));
} catch {
    process.exit(0);
}

const command = input?.tool_input?.command ?? "";
if (!GIT_WRITE.test(command)) process.exit(0);

const deleted = command.match(REMOTE_DELETE)?.[1];
if (deleted && !PROTECTED.includes(deleted.replace(/^refs\/heads\//, ""))) process.exit(0);

// symbolic-ref は、コミットがまだないブランチでも名前を返す。
const result = spawnSync("git", ["symbolic-ref", "--short", "-q", "HEAD"], {
    cwd: input.cwd || process.cwd(),
    encoding: "utf8",
});
const branch = (result.stdout ?? "").trim();

if (PROTECTED.includes(branch)) {
    console.error(
        `${branch} ブランチでの commit と push は禁止されています。作業ブランチに切り替えてから、別のコマンドとして実行してください。`,
    );
    process.exit(2);
}
