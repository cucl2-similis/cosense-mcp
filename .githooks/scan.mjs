// commit と push の前に、connect.sid の形がないかを調べる。
// 検出した値は表示しない。調べられない場合は拒否する。
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const RULE_FILE = ".betterleaks.toml";
const RULE_ID = "cosense-connect-sid";

// 正規表現は CI の検査と同じものを使う。
export function loadPattern(root) {
    const text = readFileSync(join(root, RULE_FILE), "utf8");
    const block = text.split("[[rules]]").find((part) => part.includes(`id = "${RULE_ID}"`));
    const regex = block?.match(/^regex\s*=\s*'''(.+?)'''/m)?.[1];
    if (!regex) throw new Error(`${RULE_FILE} に ${RULE_ID} の regex がありません。`);
    return new RegExp(regex);
}

// UTF-16 は1文字ごとに NUL が入るため、取り除いてから調べる。
export const contains = (pattern, content) => pattern.test(content.replaceAll("\0", ""));

export function git(cwd, ...args) {
    // latin1 は、バイナリを含むどの内容も1バイト1文字で読める。
    const result = spawnSync("git", args, { cwd, encoding: "latin1", maxBuffer: 256 * 1024 * 1024 });
    if (result.status !== 0) throw new Error(`git ${args[0]} を実行できません。`);
    return result.stdout;
}

// パスは UTF-8 に戻す。
const paths = (output) =>
    output
        .split("\0")
        .filter(Boolean)
        .map((path) => Buffer.from(path, "latin1").toString("utf8"));

function scanStaged(root, pattern) {
    const changed = git(root, "diff", "--cached", "--name-only", "-z", "--diff-filter=ACMRT", "--ignore-submodules=all");
    return paths(changed).filter((path) => contains(pattern, git(root, "cat-file", "blob", `:${path}`)));
}

// stdin は「手元の ref、手元の SHA、相手の ref、相手の SHA」の行。
function scanPush(root, pattern, stdin) {
    const tips = stdin
        .split("\n")
        .map((line) => line.split(" ")[1])
        .filter((sha) => sha && !/^0+$/.test(sha)); // すべて0はブランチの削除。
    if (tips.length === 0) return [];

    const found = [];
    const commits = git(root, "rev-list", ...tips, "--not", "--remotes").split("\n").filter(Boolean);
    for (const commit of commits) {
        const short = commit.slice(0, 7);
        if (pattern.test(git(root, "cat-file", "commit", commit))) found.push(`${short} のコミットメッセージ`);
        const changed = git(
            root,
            ...["diff-tree", "-r", "-m", "--root", "--no-commit-id", "--name-only", "-z"],
            ...["--diff-filter=ACMRT", "--ignore-submodules=all", commit],
        );
        for (const path of new Set(paths(changed))) {
            if (contains(pattern, git(root, "cat-file", "blob", `${commit}:${path}`))) found.push(`${short} の ${path}`);
        }
    }
    return found;
}

function main(mode) {
    const root = git(process.cwd(), "rev-parse", "--show-toplevel").trim();
    const rootPath = Buffer.from(root, "latin1").toString("utf8");
    const pattern = loadPattern(rootPath);
    const found =
        mode === "pre-push" ? scanPush(rootPath, pattern, readFileSync(0, "utf8")) : scanStaged(rootPath, pattern);
    if (found.length === 0) return;

    console.error(`connect.sid の形を検出したため、中止しました。`);
    for (const place of found) console.error(`  ${place.replace(new RegExp(pattern, "g"), "***")}`);
    process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        main(process.argv[2]);
    } catch (error) {
        console.error(`認証情報を検査できないため、中止しました。${error.message}`);
        process.exitCode = 1;
    }
}
