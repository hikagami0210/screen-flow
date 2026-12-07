# 画面一覧と画面遷移図をYAMLから生成する

画面はIDごとに一度だけ登録する。遷移は「どの画面の、どのUIを操作して、どこへ行くか」を同じYAMLに書く。TypeScriptが対象ユーザーごとに画面と矢印を選び、**同じデータから画面一覧と遷移図を作る**。画面名を変えたり遷移を追加したりするときは、YAMLを更新して再生成する。

```mermaid
flowchart LR
    Source["入力元を選ぶ"]
    Design["Figma"]
    Docs["Confluenceなどの資料"]
    Interview["対話"]
    Review["画面と遷移の候補・不足の確認"]
    YAML["YAML<br/>画面・遷移・ユーザー種別・外部起点"]
    Build["build.ts<br/>参照を検証し、対象ごとに抽出"]
    List["画面一覧"]
    Graph["Mermaid遷移図 .mmd"]
    CLI["Mermaid CLI<br/>画像書き出し時に実行"]
    MD["Markdown<br/>画面一覧＋Mermaid"]
    Image["遷移図のPNG・SVG"]
    Source --> Design & Docs & Interview
    Design --> Review
    Docs --> Review
    Interview --> Review
    Review --> YAML
    YAML --> Build
    Build --> List & Graph
    List --> MD
    Graph --> MD
    Graph -->|必要なときに| CLI
    CLI --> Image
```

## 入力元を選んで画面一覧と遷移図を作る

リポジトリのルートを開く。スキルは `.agents/skills/create-screen-flow/SKILL.md` にあり、各クライアントが同じファイルを読み込む。サンプルYAMLもスキルフォルダの `examples/` に入っている。

| クライアント | 呼び出し方 |
| --- | --- |
| Codex | チャットで `$create-screen-flow` を選ぶ。 |
| GitHub Copilot Chat（VS CodeのAgentモード） | チャットで `/create-screen-flow` を選ぶ。 |
| GitHub Copilot CLI | リポジトリのルートで対話セッションを起動し、`/create-screen-flow` を使う。 |
| CursorのAgent | チャットで `/create-screen-flow` を選ぶ。 |

「画面一覧と遷移図を作りたい」と伝える。メニューにスキルが表示されない場合は、チャットで「`.agents/skills/create-screen-flow/SKILL.md` を読んで、画面一覧と遷移図を作って」と指定できる。

スキル配置と呼び出し方の詳細は各クライアントの公式ガイドを参照する。[Codex](https://developers.openai.com/codex/skills)、[GitHub Copilot](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills)、[VS Code](https://code.visualstudio.com/docs/agent-customization/agent-skills#_use-skills-as-slash-commands)、[Cursor](https://cursor.com/docs/context/skills)

最初に「Figmaから」「ドキュメントから」「対話で」の3択が出る。依頼に入力元を書いておけば、その方法で始められる。

| 入力元 | 最初に渡すもの |
| --- | --- |
| Figma | 対象のセクションやフレームのリンク、フレーム一覧、書き出し画像など。MCPで読む場合も対象を絞る。 |
| ドキュメント | Confluenceの対象ページ、仕様書の該当箇所、貼り付けたメモなど。 |
| 対話 | 「誰が何をするアプリか」を一言。画面の順番や操作は続く質問に答える。 |

エージェントが画面と遷移の候補を整理し、判断に必要なことを聞いたうえでYAMLにまとめる。新規なら通常は `screens.yaml` に保存し、検証して `dist/all.md` とユーザー種別ごとの図を生成する。既存の定義を直すときは、そのファイル名と変更内容を伝える。

## サンプルを生成する

Node.js 22.18以降で、プロジェクトのルートから実行する。

```sh
npm ci
npm run build
mo dist/all.md
```

`npm run build` はスキルに同梱した `.agents/skills/create-screen-flow/examples/case-portal.yaml` を使う。別のYAMLは `npm run build -- path/to/screens.yaml` で指定できる。プレビューには `mo` など、Mermaidに対応したMarkdownビューアーを使う。

## 遷移図を画像に書き出す

画像にしたい対象の `.mmd` と出力先を指定する。拡張子でPNGとSVGを選べる。

```sh
npm run image -- -i dist/external.mmd -o dist/external.png
npm run image -- -i dist/admin.mmd -o dist/admin.svg
```

画像コマンドは `npm exec` 経由でMermaid CLIを起動する。初回はCLIとその依存パッケージを取得し、Puppeteerが描画用のChromeを用意する。通常の `npm ci` と `npm run build` はYAMLの検証とMarkdown・Mermaid定義の生成に使う。

`dist/` はビルドが成功するたびに入れ替わる。書き出した画像を残す場合は、`-o` で別の出力先を指定する。

## YAMLに書く項目

| 項目 | 内容 |
| --- | --- |
| `title` | 画面一覧と遷移図のタイトル |
| `audiences` | ユーザー種別のIDと表示名。サンプルでは `internal`、`external`、`admin` |
| `screens` | 画面IDごとの `name`、任意の `path`・`audiences`・`figmaUrl` |
| `external` | 任意。メールなどアプリ外の起点のIDと表示名。遷移図にだけ表示される |
| `transitions` | `from` と `to` に画面または外部起点のID、`via` に操作元を指定する。条件は任意の `when` に書く。対象種別を絞る場合は `audiences` を指定する |

画面や遷移の `audiences` を省略すると全種別が対象になる。ユーザー種別別の図には、対象ユーザーが両端の画面を使える経路を表示する。外部起点は、その図に残った経路に接続しているときに表示する。`when` は図に載せる条件の説明文として扱う。

ユーザー種別は対象アプリの設計上の分類。サンプルでは社内ダッシュボードに `[internal, admin]` を指定し、両方の図に載せている。全体図には全種別の画面と遷移がまとまる。

### Figmaのデザインをひも付ける

画面の `figmaUrl` に、Figmaで対象フレームを選択してコピーしたHTTPSリンクを貼る。下の `YOUR_FILE_KEY` と `node-id` は記述例。画面一覧にリンク付きの画面が含まれる場合は、MarkdownにFigma列を表示する。同じパスの画面でも、画面IDごとに別のフレームを指定できる。

```yaml
screens:
  cases-external:
    name: 案件一覧（社外）
    path: /cases
    audiences: [external]
    figmaUrl: 'https://www.figma.com/design/YOUR_FILE_KEY?node-id=12-34'
```

## サンプルの遷移

```mermaid
flowchart LR
    Form["申請フォーム"]
    Confirm["申請内容の確認"]
    Complete["申請完了"]
    Detail["案件詳細"]
    Review["案件審査"]
    Form -->|"確認へ（入力エラー）"| Form
    Form -->|"確認へ（入力チェックOK）"| Confirm
    Confirm -->|"入力に戻る"| Form
    Confirm -->|"送信"| Complete
    Complete -->|"案件詳細リンク"| Detail
    Detail -->|"審査を開始（審査待ち）"| Review
    Review -->|"承認"| Detail
    Review -->|"差し戻す"| Detail
    Detail -->|"修正して再申請（差し戻し済み）"| Form
```

上の図は全体図から申請と審査の経路を抜き出したもの。社外ユーザーの図には申請と修正・再申請が、社内ユーザーと管理者の図には審査と承認・差し戻しが表示される。

サンプルには、パンくずで案件一覧へ戻る経路と、通知メールから案件詳細に入る経路もある。メールから開くと、未ログイン時はログイン画面を経由する。

## 出力とソース

| ファイル | 内容 |
| --- | --- |
| `dist/all.md`、`dist/<種別ID>.md` | 画面一覧とMermaidコード |
| `dist/*.mmd` | Mermaid定義 |
| `npm run image` の `-o` で指定したファイル | 遷移図だけを書き出したPNG・SVG |
| `build.ts` | 検証・抽出・書き出しを実行するスクリプト |
| `.agents/skills/create-screen-flow/examples/case-portal.yaml` | 社内・社外・管理者を含むサンプル定義 |
| `.agents/skills/create-screen-flow/SKILL.md` | 入力元ごとに画面定義を作成・更新し、出力を検証するための手順 |
