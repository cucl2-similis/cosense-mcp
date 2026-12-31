// Claude Code の hook (check-secret.mjs) のテスト。
// gh は実行せず、hook に渡す JSON だけを作る。
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRepo, dummyValue, ID } from "../../../.githooks/tests/helpers.mjs";

const runHook = (repo, command) =>
    repo.run("node", [".claude/hooks/check-secret.mjs"], {
        input: JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: repo.dir }),
    });

// 終了コード 2 が拒否、0 が許可。
const assertRejected = (result) => assert.equal(result.status, 2, result.output);
const assertAllowed = (result) => assert.equal(result.status, 0, result.output);

test("CH-01: gh の書き込みコマンドに値が直接あれば拒否する", (t) => {
    const repo = createRepo(t);
    const result = runHook(repo, `gh issue create --title t --body "${dummyValue()}"`);
    assertRejected(result);
    assert.ok(!result.output.includes(ID), "表示に値が含まれている");
});

test("CH-02: --body-file のファイルに値があれば拒否する", (t) => {
    const repo = createRepo(t);
    repo.write("body.md", `${dummyValue()}\n`);
    const result = runHook(repo, "gh pr create --title t --body-file body.md");
    assertRejected(result);
    assert.ok(!result.output.includes(ID), "表示に値が含まれている");
});

test("CH-06: UTF-16 の --body-file に値があれば拒否する", (t) => {
    const repo = createRepo(t);
    repo.write("body.md", Buffer.from(`\uFEFF${dummyValue()}\r\n`, "utf16le"));
    assertRejected(runHook(repo, "gh pr create --title t --body-file body.md"));
});

test("CH-03: 値のない gh の書き込みと、無関係なコマンドは許可する", (t) => {
    const repo = createRepo(t);
    for (const command of ['gh issue create --title t --body "hello"', "gh issue view 1", "ls -a"]) {
        assertAllowed(runHook(repo, command));
    }
});

test("CH-04: core.hooksPath が未設定なら commit と push を拒否して設定方法を表示する", (t) => {
    const repo = createRepo(t, { hooks: false });
    for (const command of ['git commit -m "x"', "git push"]) {
        const result = runHook(repo, command);
        assertRejected(result);
        assert.match(result.output, /git config core\.hooksPath \.githooks/);
    }
});

test("CH-05: core.hooksPath が設定済みなら commit と push を許可する", (t) => {
    const repo = createRepo(t);
    for (const command of ['git commit -m "x"', "git push"]) {
        assertAllowed(runHook(repo, command));
    }
});
