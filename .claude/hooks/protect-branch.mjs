// PreToolUse hook: main と develop への commit と push を止める。
// 権限設定はコマンドの文字列しか見られないため、今いるブランチの判定と、push の宛先の判定をここで補う。
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const PROTECTED = ["main", "develop"];

// `git -C dir commit` や `git -c key=value push` のような、全体オプション付きの形も対象にする。
const GLOBAL_OPTIONS = String.raw`(?:\s+-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|\s+--[\w-]+(?:=\S+)?)*`;
const GIT_WRITE = new RegExp(String.raw`\bgit(?:\.exe)?${GLOBAL_OPTIONS}\s+(?:commit|push)(?![\w-])`);
const GIT_PUSH = new RegExp(String.raw`\bgit(?:\.exe)?${GLOBAL_OPTIONS}\s+push(?![\w-])([^]*)$`);

// push の引数から、書き込み先のブランチ名を取り出す。
// 全ブランチを対象にする指定 (--all、--mirror) は、保護対象を含むとみなす。
function pushTargets(args) {
    const targets = [];
    const positional = [];
    let isDelete = false;
    for (const token of args.trim().split(/\s+/).filter(Boolean)) {
        if (token === "--all" || token === "--mirror") return { targets: PROTECTED, isDelete };
        if (token === "--delete" || token === "-d") isDelete = true;
        else if (!token.startsWith("-")) positional.push(token);
    }
    // 先頭はリモート名で、残りが refspec (`src:dst`、`:dst`、`dst`)。
    for (const spec of positional.slice(1)) {
        const dest = spec.replace(/^\+/, "").split(":").pop().replace(/^refs\/heads\//, "");
        if (dest) targets.push(dest);
    }
    return { targets, isDelete };
}

let input;
try {
    input = JSON.parse(readFileSync(0, "utf8"));
} catch {
    process.exit(0);
}

const command = input?.tool_input?.command ?? "";
const deny = (message) => {
    console.error(message);
    process.exit(2);
};

// `&&` や `;` でつないだ場合も、1つずつ調べる。
const segments = command.split(/&&|\|\||[;|\n]/).filter((segment) => GIT_WRITE.test(segment));
if (segments.length === 0) process.exit(0);

// マージ後の後片付けは develop で行うため、保護対象でない単独のリモートブランチ削除は、ブランチの判定から外す。
const needsBranchCheck = [];
for (const segment of segments) {
    const push = segment.match(GIT_PUSH);
    if (!push) {
        needsBranchCheck.push(segment);
        continue;
    }
    const { targets, isDelete } = pushTargets(push[1]);
    const hit = targets.find((target) => PROTECTED.includes(target));
    if (hit) deny(`${hit} ブランチへの push は禁止されています。作業ブランチを push して、PR を作ってください。`);
    if (!(isDelete && targets.length > 0)) needsBranchCheck.push(segment);
}
if (needsBranchCheck.length === 0) process.exit(0);

// symbolic-ref は、コミットがまだないブランチでも名前を返す。
const result = spawnSync("git", ["symbolic-ref", "--short", "-q", "HEAD"], {
    cwd: input.cwd || process.cwd(),
    encoding: "utf8",
});
const branch = (result.stdout ?? "").trim();

if (PROTECTED.includes(branch)) {
    deny(
        `${branch} ブランチでの commit と push は禁止されています。作業ブランチに切り替えてから、別のコマンドとして実行してください。`,
    );
}
