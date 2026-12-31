// PreToolUse hook: gh で書き込む内容の認証情報と、Git のフックの未設定を調べる。
// commit と push の内容は、Git のフック (.githooks/) が調べる。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { contains, git, loadPattern } from "../../.githooks/scan.mjs";

const GH = /\bgh(?:\.exe)?\s/;
const GIT_WRITE =
    /\bgit(?:\.exe)?(?:\s+-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|\s+--[\w-]+(?:=\S+)?)*\s+(?:commit|push)(?![\w-])/;
// 本文をファイルから読む指定。
const FILE_FLAGS = ["--body-file", "--notes-file", "--input", "-F", "--field"];

const deny = (message) => {
    console.error(message);
    process.exit(2);
};

// 引用符の中は1語として扱う。ヒアドキュメントの本文は、指定として読まない。
function words(command) {
    const withoutHeredoc = command.replace(/(<<-?\s*(['"]?)(\w+)\2[^\n]*)\n[\s\S]*?\n\s*\3(?=\s|$)/g, "$1");
    return withoutHeredoc.match(/(?:"(?:\\.|[^"\\])*"|'[^']*'|[^\s"';&|]+)+/g) ?? [];
}

function bodyFiles(command) {
    const files = [];
    const list = words(command);
    for (let i = 0; i < list.length; i++) {
        const [flag, ...rest] = list[i].split("=");
        if (!FILE_FLAGS.includes(flag)) continue;
        let value = (rest.length > 0 ? rest.join("=") : (list[i + 1] ?? "")).replace(/["']/g, "");
        // gh api の `-F key=@file` はファイル、`-F key=value` はそのままの値。
        if (value.includes("=")) value = value.split("=").slice(1).join("=").match(/^@(.+)/)?.[1] ?? "";
        // `-` は標準入力で、内容はコマンドの文字列として調べる。
        if (value && value !== "-") files.push(value);
    }
    return files;
}

// Git Bash の `/c/...` を、Windows のパスに直す。
const toPath = (cwd, file) =>
    resolve(cwd, process.platform === "win32" ? file.replace(/^\/([a-zA-Z])\//, "$1:/") : file);

function check(input) {
    const command = input?.tool_input?.command ?? "";
    const cwd = input?.cwd || process.cwd();
    const writesGit = GIT_WRITE.test(command);
    const writesGh = GH.test(command);
    if (!writesGit && !writesGh) return;

    const root = git(cwd, "rev-parse", "--show-toplevel").trim();

    if (writesGit) {
        let hooksPath = "";
        try {
            hooksPath = git(cwd, "config", "--get", "core.hooksPath").trim();
        } catch {
            // 未設定の場合は、git が失敗する。
        }
        if (!/(^|[\\/])\.githooks[\\/]?$/.test(hooksPath)) {
            deny(
                "Git のフックが未設定のため、commit と push を止めました。" +
                    "次のコマンドを実行してください: git config core.hooksPath .githooks",
            );
        }
    }

    if (writesGh) {
        const pattern = loadPattern(root);
        if (pattern.test(command)) deny("コマンドに connect.sid の形があるため、中止しました。");
        for (const file of bodyFiles(command)) {
            let content;
            try {
                content = readFileSync(toPath(cwd, file), "latin1");
            } catch {
                deny(`本文のファイル ${file} を読めないため、中止しました。ファイルを作ってから実行してください。`);
            }
            if (contains(pattern, content)) deny(`${file} に connect.sid の形があるため、中止しました。`);
        }
    }
}

try {
    check(JSON.parse(readFileSync(0, "utf8")));
} catch (error) {
    deny(`認証情報を検査できないため、中止しました。${error.message}`);
}
