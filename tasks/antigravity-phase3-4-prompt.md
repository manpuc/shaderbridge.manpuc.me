# Antigravity 投入プロンプト: Phase 3 + Phase 4

対象リポジトリ: manpuc/shaderbridge.manpuc.me（製品名 ShaderBridge、公開先 shaderbridge.manpuc.me）
作業ブランチを切り、Draft PR で返すこと。main へ直接 push しない。デプロイしない。

---

あなたは Minecraft シェーダーパック翻訳 Web アプリの実装担当です。仕様はリポジトリ内の SPEC.md（承認済み）が唯一の正です。先に SPEC.md と tasks/plan.md、tasks/todo.md を読み、Phase 3（タスク 3-1, 3-2）と Phase 4（タスク 4-1, 4-2, 4-3）を実装してください。Phase 0 / 1 は完了済みで、核ライブラリ（src/lib/lang/ の pairs / parse / protect / merge、src/lib/pack/zip.ts）と i18n 骨格（src/lib/i18n/、ja のみ）はテスト付きで存在します。これらの API とテストは壊さないでください。

実装内容:
- TranslationEngine インターフェース（SPEC 2.4 の定義どおり、言語ペアを引数で受ける）と Chrome Translator 実装: Translator.availability の3状態、downloadable の時は user gesture 起点で Translator.create を呼び進捗を出す、unavailable の時は理由表示と Transformers.js 側への誘導（自動開始はしない）
- 翻訳フロー制御: zip 読込 → ペア定義から en_US.lang 検出 → 既存 ja_JP.lang 読込 → 未訳だけ翻訳（保護処理を必ず通す）→ 編集用データ化。途中失敗・キャンセルでも未訳は原文で埋め、キーを落とさない
- UI: DropZone、EnginePicker（状態表示と誘導）、進捗とキャンセル、ReviewTable（キー／原文／訳文の編集、検索、フィルタ＝未訳・警告・既存、警告表示、全件確認なしでダウンロード可）、ダウンロード生成（ファイル名はペア定義の接尾辞）
- 表示文言は全て src/lib/i18n/ の辞書経由にする。コンポーネントやページに文言を直書きしない
- zip の内容をサーバーへ送る実装は入れない。ネットワーク送信はモデル／言語パック取得のみ

進め方の規則（Ponytail）:
- YAGNI: 必要になるまで抽象化や汎用化を足さない。標準機能と既存コード（特に PackBridge 由来の部品と核ライブラリ）を先に使い、新規依存は追加しない。追加が必要なら PR 説明に理由を書き、勝手に入れない
- 差分は最小にする。関係ないファイルのリファクタや整形をしない
- 入力検証、セキュリティ、エラー処理を省略して短くしない。特に zip のパス処理、保護対象（§コード、URL、改行リテラル）の復元、キー欠落の防止は仕様どおりに守る
- テストを先に書く対象はフロー制御（flow.test.ts）: 途中失敗・キャンセル時の原文フォールバックとキー完全性

完了条件:
- pnpm build が通る、pnpm test が全件通る（既存22件を壊さない）
- tasks/todo.md の 3-1, 3-2, 4-1, 4-2, 4-3 にチェックを入れる
- Draft PR の説明に、実装範囲、テストとビルドの結果、仕様から外れた点があればその理由を書く

対象外: Transformers.js エンジン実装（Phase 5、別途判断）、多言語辞書の追加、guide / faq 等の公開対応、デプロイ。
