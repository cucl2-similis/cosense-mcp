// フックのテストで共通に使う、一時リポジトリの操作。
// このリポジトリとグローバル設定は変えない。
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// テストの対象。一時リポジトリに、同じ配置でコピーする。
const TARGETS = [
    ".betterleaks.toml",
    ".githooks/pre-commit",
    ".githooks/pre-push",
    ".githooks/scan.mjs",
    ".claude/hooks/check-secret.mjs",
    ".claude/hooks/protect-branch.mjs",
];

export const ID = "a".repeat(32);
export const SIGNATURE = "b".repeat(43);

// ダミー値は実行時に組み立てる (完成した形を書くと、このファイルが検出されるため)。
export function dummyValue(prefix = "s%3A", id = ID) {
    return `${prefix}${id}.${SIGNATURE}`;
}

export function createRepo(t, { hooks = true } = {}) {
    const base = mkdtempSync(join(tmpdir(), "hook-test-"));
    t.after(() => rmSync(base, { recursive: true, force: true }));

    const dir = join(base, "work");
    const remote = join(base, "remote.git");
    const globalConfig = join(base, "gitconfig");
    writeFileSync(globalConfig, "");
    const env = { ...process.env, GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: "1" };

    const run = (command, args, options = {}) => {
        const result = spawnSync(command, args, { cwd: dir, env, encoding: "utf8", ...options });
        return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
    };
    const git = (...args) => run("git", args);
    const mustGit = (...args) => {
        const result = git(...args);
        if (result.status !== 0) throw new Error(`git ${args.join(" ")} が失敗した: ${result.output}`);
        return result;
    };
    const write = (path, content) => {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), content);
    };

    mkdirSync(dir);
    run("git", ["init", "--bare", "-q", remote]);
    mustGit("init", "-q", "-b", "feature/test");
    mustGit("config", "user.name", "test");
    mustGit("config", "user.email", "test@example.invalid");
    mustGit("remote", "add", "origin", remote);
    write("README.md", "test\n");
    mustGit("add", "README.md");
    mustGit("commit", "-q", "-m", "init");
    mustGit("push", "-q", "-u", "origin", "feature/test");

    for (const target of TARGETS) {
        const source = join(ROOT, target);
        if (!existsSync(source)) continue;
        mkdirSync(dirname(join(dir, target)), { recursive: true });
        cpSync(source, join(dir, target));
    }

    const enableHooks = () => mustGit("config", "core.hooksPath", ".githooks");
    if (hooks) enableHooks();

    const commitFile = (path, content, message = "test") => {
        write(path, content);
        mustGit("add", path);
        return git("commit", "-q", "-m", message);
    };

    return { dir, git, mustGit, run, write, commitFile, enableHooks };
}
