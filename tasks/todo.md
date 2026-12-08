# Tasks: シェーダーパック翻訳アプリ — V1

Plan: `plan.md` / Spec: `../SPEC.md`

- [x] Task 0-1: プロジェクト初期化（PackBridge 土台のコピー、依存と Vitest 導入）
  - Acceptance: `pnpm build` が通り、空ページが表示される
  - Verify: build ログと表示確認
  - Files: package.json, astro.config.mjs, tsconfig.json, src/layouts/, src/styles/

- [x] Task 0-2: 流用部品と i18n 骨格の移植（Footer / ThemeToggle / IntroAccordion / useFileDrop、i18n は ja のみ）
  - Acceptance: ダーク／ライト切替が動き、文言が辞書経由で表示される
  - Verify: ブラウザ確認
  - Files: src/components/, src/hooks/, src/lib/i18n/

- [x] Task 1-1: 言語ペア定義表
  - Acceptance: 英→日ペアから元／先ファイル名と出力接尾辞が導ける。テストあり
  - Verify: `pnpm test`
  - Files: src/lib/lang/pairs.ts, pairs.test.ts

- [x] Task 1-2: 行保持パーサとシリアライザ
  - Acceptance: コメント・空行・順序・値内 `=`・行末コメント・BOM を往復で保持できる。テストあり
  - Verify: `pnpm test`
  - Files: src/lib/lang/parse.ts, parse.test.ts

- [x] Task 1-3: 保護・復元と警告判定
  - Acceptance: §コード、URL、`\n` がダミー翻訳を挟んでも完全復元でき、数字欠落と空訳を警告にできる。テストあり
  - Verify: `pnpm test`
  - Files: src/lib/lang/protect.ts, protect.test.ts

- [x] Task 1-4: 既存訳マージ
  - Acceptance: 既存訳は残り、未訳だけが翻訳対象になり、出力キー集合が原文と一致する。テストあり
  - Verify: `pnpm test`
  - Files: src/lib/lang/merge.ts, merge.test.ts

- [x] Task 1-5: zip 入出力
  - Acceptance: ja_JP.lang 以外はバイト一致、トップフォルダ形式を検出できる。テストあり
  - Verify: `pnpm test`
  - Files: src/lib/pack/zip.ts, zip.test.ts

- [x] Task 2-1: スパイク S1（Transformers 英→日モデル実測）
  - Result (2026-12-08): 不採用。Kadonox/opus-tatoeba-en-ja-onnx (q8) は 252.6MB、短い設定ラベル19件中まともな訳は6件のみ。V1 は Chrome Translator のみで確定（本人が決定）。詳細は tasks/spike-transformers.md
  - Acceptance: 候補モデルのサイズ・取得時間・推論時間・訳質の実測レポートがあり、採用可否の材料が揃う
  - Verify: レポートを本人が確認し、SPEC の Open Question 1 を更新する
  - Files: tasks/spike-transformers.md

- [ ] Task 2-2: スパイク S2（Chrome Translator 実測）
  - Note (2026-12-08): Muse 環境では実測できないため、Task 6-1/6-2 と合わせて本人の Chrome で実測する
  - Acceptance: Complementary 規模の全訳時間と分割粒度の実測があり、進捗／キャンセル設計が決まる
  - Verify: レポート記録
  - Files: tasks/spike-chrome-translator.md

- [x] Task 3-1: TranslationEngine インターフェースと Chrome 実装
  - Acceptance: availability の3状態、モデル取得（user gesture 起点）、進捗、キャンセルが動く
  - Verify: ブラウザでダミー zip を使って確認
  - Files: src/lib/translate/engine.ts, chrome.ts

- [x] Task 3-2: 翻訳フロー制御（読込→検出→既存訳→未訳翻訳→編集データ）
  - Acceptance: 途中失敗・キャンセルでも未訳が原文で埋まり、キーが欠けない
  - Verify: `pnpm test` と手動確認
  - Files: src/lib/translate/flow.ts, flow.test.ts

- [x] Task 4-1: DropZone と EnginePicker と進捗 UI
  - Acceptance: zip のドロップ／選択、エンジン状態表示、代替への誘導、進捗とキャンセルが操作できる
  - Verify: ブラウザ確認
  - Files: src/components/translator/DropZone.tsx, EnginePicker.tsx

- [x] Task 4-2: ReviewTable（確認・編集画面）
  - Acceptance: 検索、フィルタ（未訳／警告／既存）、編集、警告表示が動き、全件確認なしでダウンロードできる
  - Verify: ブラウザ確認
  - Files: src/components/translator/ReviewTable.tsx

- [x] Task 4-3: ページ組み立てとダウンロード生成
  - Acceptance: トップページで全フローが完走し、`_ja.zip` がダウンロードできる。文言の直書きがない
  - Verify: `pnpm build`、ブラウザ確認、辞書経由の目視確認
  - Files: src/pages/index.astro, src/lib/i18n/ja.ts

- [-] Task 5-1: Transformers.js エンジン実装（Task 2-1 の採用判定後）
  - Skipped (2026-12-08): S1 不採用のため V1 では実装しない。Firefox 対応が必要になった時点で M2M100 等で再スパイクする
  - Acceptance: Worker + WASM で翻訳でき、モデル取得のサイズと進捗が表示される
  - Verify: Firefox で全フロー完走
  - Files: src/lib/translate/translate.worker.ts, worker-client.ts

- [ ] Task 6-1: 実パック検証（BSL / Complementary Reimagined）
  - Acceptance: SPEC セクション9の成功基準1〜8をチェックし結果を記録する
  - Verify: tasks/verification-v1.md に記録
  - Files: tasks/verification-v1.md

- [ ] Task 6-2: ゲーム内確認（本人）
  - Acceptance: 生成パックを Iris で読み込み、設定画面が日本語表示になることを本人が確認する
  - Verify: 本人の報告
  - Files: tasks/verification-v1.md
