# Todo Scheduler 開発ガイド

- アプリ本体は `docs/` 配下の HTML、CSS、JavaScript。GitHub Pages で動作し、データはブラウザの LocalStorage に保存される。
- 作業開始時に対象ブランチの最新ソースと既存テストを確認する。
- 仕様・UI/UX の変更はユーザーと合意した方針に沿って行う。無関係な動作変更を避ける。
- 改修は作業ブランチで行う。main への直接 push やマージはユーザーの明示的な指示がない限り行わない。
- 変更後は `npm test` を実行する。既存の回帰テストを維持し、新しい仕様や不具合修正には必要なテストを追加する。
- 技術的な全体構成は [development/ARCHITECTURE.md](development/ARCHITECTURE.md)、設計意図・維持したい仕様は [development/DESIGN_DECISIONS.md](development/DESIGN_DECISIONS.md) を確認する。仕様変更時は関係する資料も更新する。
- テスト環境と追加方法は `tests/README.md` を参照する。
- 実機での操作感、視認性、音の再生については自動テストに加えてユーザーの PC・スマホ確認を残す。
- PR には変更内容、検証結果、実機確認が必要なポイントをまとめる。
