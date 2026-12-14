# 自動テスト

## 実行方法

Node.js 24 LTS（24 以上）を用意し、リポジトリのルートで実行します。
通常のテストは Node.js 標準機能だけを使用するため、npm install は不要です。

```sh
npm test
```

すべてのテストスイートを独立した Node プロセスで実行し、最後に成功グループ数とスイート数を表示します。
1 スイートでも失敗した場合は終了コード 1 になります。
日付に関するテストは日本時間に固定して実行します。

## テスト対象

| ファイル | 主な検証内容 | 整備時のグループ数 |
| --- | --- | ---: |
| test-regression.cjs | 予定日・日替わり・未起動日・タスク展開・通知・完了済み保護・週間一括編集 | 197 |
| test-ui-logic.cjs | 表示・並べ替え・過去タスク編集・スクロール・メニュー | 13 |
| test-manager.cjs | モーダル管理・スクロールロック・未保存確認・トースト操作 | 48 |
| test-weekly-modal.cjs | 週間一括編集の確認モーダル・適用先・取消 | 10 |
| test-queue.cjs | WAV 読み込み優先度・再生キュー・期限・再生制限解除 | 35 |
| test-settings.cjs | 設定・折り畳み・保存・未保存検出 | 30 |
| test-toast.cjs | 通知トースト・システム警告・通知表示状態 | 36 |
| **合計** | | **369** |

1 グループに複数のアサーションを含む場合があります。
テストは現在の checkout の `docs/` を読み込み、過去の作業フォルダやコピーした本体コードに依存しません。
DOM・LocalStorage・時刻・Web Audio API などはテスト用のモックを利用します。
`fixtures/` の未起動日用スニペットは VM 内でのみ実行し、本番データには触れません。

個別に調査する場合は、たとえば以下を実行できます（日本時間が必要なスイートは通常の npm test を推奨）。

```sh
node tests/test-weekly-modal.cjs
```

## GitHub Actions

Pull Request の作成・更新、main への push、手動実行で `npm test` が実行されます。
結果は Pull Request の Checks と Actions タブで確認できます。
テストを追加した際は、関連するスイートも更新してください。

## ブラウザテスト（任意）

`test-browser.cjs` は Playwright / Chromium を使用して 320・390・1024 px で
週間一括編集の表示幅、曜日選択、キャンセル、保存、リロードを確認します。
通常の `npm test` とは分離しています。依存関係は必要に応じてローカルにインストールします。

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
npm run test:browser
```

Linux でブラウザ依存ライブラリがない場合は `npx playwright install --with-deps chromium` を使用できます。
システムの Chromium を使う場合は環境変数 `CHROMIUM_PATH` で実行ファイルを指定できます。
テスト専用の localhost とブラウザコンテキストを用い、実利用の LocalStorage は変更しません。
初回整備時は実行環境に Chromium の実体がなかったため、このスイートのみブラウザ実行は未確認です。

## 今後の改修

- 既存の挙動を変える場合は、意図した仕様をテストにも反映する。
- 不具合修正では、できるだけ再現テストを追加してから修正する。
- 仕様ごとにテストを追加・整理し、失敗時のアサーションを確認する。
- CSS の実際の見え方、タッチ操作、ブラウザの自動再生制限、音の聞こえ方などは
  モックテストだけでは保証できないため、PC・スマホ実機で確認する。
