---
name: mcp-verification
description: MCP Inspector による実機確認の手順。ツールの動作が変わる変更と依存の更新で、完了を報告する前に参照する。
---

## 進め方
1. `./mvnw clean package` で JAR をビルドする。
2. 下の起動コマンドを利用者に案内し、確認を依頼する。
3. 利用者の確認報告を受けてから、完了とする。

## 起動コマンド
利用者の環境で `JAVA_HOME`、`COSENSE_PROJECT_NAME`、`COSENSE_CONNECT_SID` が設定されていることが前提。\
環境変数は、`-e` で渡さないとサーバーに届かない。\
JAR 名の版は、`pom.xml` の版に合わせる。

PowerShell:

```powershell
npx @modelcontextprotocol/inspector -e "COSENSE_PROJECT_NAME=$env:COSENSE_PROJECT_NAME" -e "COSENSE_CONNECT_SID=$env:COSENSE_CONNECT_SID" "$env:JAVA_HOME\bin\java.exe" -jar .\target\cosense-mcp-1.1.0-SNAPSHOT.jar
```

コマンドプロンプト:

```bat
npx @modelcontextprotocol/inspector -e "COSENSE_PROJECT_NAME=%COSENSE_PROJECT_NAME%" -e "COSENSE_CONNECT_SID=%COSENSE_CONNECT_SID%" "%JAVA_HOME%\bin\java.exe" -jar target\cosense-mcp-1.1.0-SNAPSHOT.jar
```

## 確認項目
- `cosense_search_pages` と `cosense_get_page` が一覧に表示される。
- 両方のツールを呼び出して、応答が返る。

## 注意
- `connect.sid` の値と非公開ページの内容は、チャット、Issue、PR に貼らないよう伝える。
- 確認が終わったら、Inspector を停止するよう伝える。
