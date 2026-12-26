// Git のフック (pre-commit、pre-push) のテスト。
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createRepo, dummyValue, ID } from "./helpers.mjs";

const assertRejected = (result) => {
    assert.notEqual(result.status, 0, "拒否されるはずの操作が成功した");
    assert.match(result.output, /connect\.sid/);
};
const assertAllowed = (result) => assert.equal(result.status, 0, result.output);

test("SC-01: ステージした内容にダミー値があれば commit を拒否する", (t) => {
    const repo = createRepo(t);
    assertRejected(repo.commitFile("a.txt", `${dummyValue()}\n`));
});

test("SC-02: ステージした内容に値がなければ commit を許可する", (t) => {
    const repo = createRepo(t);
    assertAllowed(repo.commitFile("a.txt", "hello\n"));
});

test("SC-03: ダミー値がステージしていない変更だけにあれば commit を許可する", (t) => {
    const repo = createRepo(t);
    repo.write("a.txt", "hello\n");
    repo.mustGit("add", "a.txt");
    repo.write("a.txt", `${dummyValue()}\n`);
    assertAllowed(repo.git("commit", "-q", "-m", "test"));
});

test("SC-04: 未 push のコミットにダミー値があれば push を拒否する", (t) => {
    const repo = createRepo(t, { hooks: false });
    assertAllowed(repo.commitFile("a.txt", `${dummyValue()}\n`));
    repo.enableHooks();
    assertRejected(repo.git("push"));
});

test("SC-05: 後のコミットで削除しても、履歴に残っていれば push を拒否する", (t) => {
    const repo = createRepo(t, { hooks: false });
    assertAllowed(repo.commitFile("a.txt", `${dummyValue()}\n`));
    assertAllowed(repo.commitFile("a.txt", "removed\n"));
    repo.enableHooks();
    assertRejected(repo.git("push"));
});

test("SC-06: 未 push のコミットに値がなければ push を許可する", (t) => {
    const repo = createRepo(t);
    assertAllowed(repo.commitFile("a.txt", "hello\n"));
    assertAllowed(repo.git("push"));
});

for (const prefix of ["s%3A", "s%3a", "s:"]) {
    test(`SC-07: ${prefix} の形を検出する`, (t) => {
        const repo = createRepo(t);
        assertRejected(repo.commitFile("a.txt", `${dummyValue(prefix)}\n`));
    });
}

test("SC-07: 値の部分が23文字の短い形は検出しない", (t) => {
    const repo = createRepo(t);
    assertAllowed(repo.commitFile("a.txt", `${dummyValue("s%3A", "a".repeat(23))}\n`));
});

test("SC-08: 拒否の表示に値を含めない", (t) => {
    const repo = createRepo(t);
    const result = repo.commitFile("a.txt", `${dummyValue()}\n`);
    assertRejected(result);
    assert.ok(!result.output.includes(ID), "表示に値が含まれている");
});

test("SC-10: UTF-16 のファイルにダミー値があれば commit を拒否する", (t) => {
    const repo = createRepo(t);
    // Windows PowerShell の `>` が作る形 (BOM 付きの UTF-16LE)。
    assertRejected(repo.commitFile("a.txt", Buffer.from(`\uFEFF${dummyValue()}\r\n`, "utf16le")));
});

test("SC-09: ルールを読めなければ拒否する", (t) => {
    const repo = createRepo(t);
    rmSync(join(repo.dir, ".betterleaks.toml"), { force: true });
    const result = repo.commitFile("a.txt", "hello\n");
    assert.notEqual(result.status, 0, "拒否されるはずの操作が成功した");
    assert.match(result.output, /\.betterleaks\.toml/);
});
