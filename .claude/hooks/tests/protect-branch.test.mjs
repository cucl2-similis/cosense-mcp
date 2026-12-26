// Claude Code の hook (protect-branch.mjs) のテスト。
// git の commit と push は実行せず、hook に渡す JSON だけを作る。
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRepo } from "../../../.githooks/tests/helpers.mjs";

const runHook = (repo, input) => repo.run("node", [".claude/hooks/protect-branch.mjs"], { input });
const runCommand = (repo, command) =>
    runHook(repo, JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: repo.dir }));

// 終了コード 2 が拒否、0 が許可。
const assertEach = (repo, commands, status) => {
    for (const command of commands) {
        const result = runCommand(repo, command);
        assert.equal(result.status, status, `${command}: ${result.output}`);
    }
};

const onBranch = (t, branch) => {
    const repo = createRepo(t);
    repo.mustGit("switch", "-q", "-c", branch);
    return repo;
};

for (const branch of ["main", "develop"]) {
    test(`PB-01: ${branch} での commit と push を拒否する`, (t) => {
        assertEach(onBranch(t, branch), ['git commit -m "x"', "git push"], 2);
    });
}

test("PB-02: 作業ブランチでの commit と push を許可する", (t) => {
    assertEach(createRepo(t), ['git commit -m "x"', "git push", "git push -u origin feature/x"], 0);
});

test("PB-03: 作業ブランチから main と develop 宛ての push を拒否する", (t) => {
    const commands = [
        "git push origin main",
        "git push origin feature:main",
        "git push origin HEAD:refs/heads/develop",
        "git push origin +develop",
        "git push origin --delete main",
        "git push origin :main",
    ];
    assertEach(createRepo(t), commands, 2);
});

test("PB-04: --all と --mirror の push を拒否する", (t) => {
    assertEach(createRepo(t), ["git push --all", "git push --mirror"], 2);
});

test("PB-05: develop で、作業ブランチのリモート削除だけは許可する", (t) => {
    assertEach(onBranch(t, "develop"), ["git push origin --delete feature/x"], 0);
});

test("PB-06: 全体オプション付きの commit も拒否する", (t) => {
    assertEach(onBranch(t, "develop"), ['git -C . commit -m "x"', "git -c user.name=x commit -m y"], 2);
});

test("PB-07: commit と push 以外のコマンドは許可する", (t) => {
    assertEach(onBranch(t, "develop"), ["git status", "git commit-tree HEAD^{tree}", "ls -a"], 0);
});

test("PB-08: 入力を解析できない場合は許可する", (t) => {
    const result = runHook(onBranch(t, "develop"), "not json");
    assert.equal(result.status, 0, result.output);
});
