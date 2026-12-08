# Plan: シェーダーパック翻訳アプリ — V1

Spec: `../SPEC.md`（approved 2026-12-08）
進め方: 上流の不確実性を先に潰し、核（lib）をテストで固めてから UI を乗せる。垂直スライスは「Chrome Translator で1本通る」を最初の到達点にする。

## フェーズと依存関係

```
Phase 0  土台づくり
Phase 1  核ライブラリ（パーサ／保護／マージ／zip） ── テスト先行
Phase 2  スパイク2件（Transformers モデル特定／Chrome Translator 実測）※ Phase 1 と並行可
Phase 3  Chrome Translator エンジン＋翻訳フロー
Phase 4  UI（DropZone／エンジン選択／進捗／確認・編集／ダウンロード）＋ i18n 土台
Phase 5  Transformers.js エンジン（Phase 2 の判定が成立の場合のみ）
Phase 6  実パック検証と仕上げ
```

依存: 0 → 1 → 3 → 4 → 6。2 は 1 と並行可で、5 は 2 の判定待ち。5 が不成立でも V1 は Chrome 本命で成立する（その場合は Transformers を「未対応」表示にして出す判断を本人と確認する）。

## Phase 0: 土台づくり
- PackBridge（packbridge-fix）を土台に新規プロジェクトを起こす。Astro + React 19 + TypeScript + pnpm、Vitest 導入
- 流用部品を移す: Layout、Footer、ThemeToggle、IntroAccordion、global.css、useFileDrop
- i18n の骨格（config / types / ja / index）を PackBridge 構造で置く。辞書は ja のみ
- 検証: `pnpm build` が通り、空のトップページが表示される

## Phase 1: 核ライブラリ
SPEC セクション7の単体テストを先に書き、実装で満たす。
- 言語ペア定義表（`lang/pairs.ts`）: V1 は英→日のみ有効化
- 行保持パーサとシリアライザ（`lang/parse.ts`）: コメント・空行・順序を保持
- 保護・復元と警告判定（`lang/protect.ts`）: §コード、URL、`\n`、数字欠落の検出
- 既存訳マージ: 出力キー集合 = 原文キー集合を保証
- zip 入出力（`pack/zip.ts`）: fflate、ja_JP.lang 以外はバイト一致、トップフォルダ形式の検出
- 検証: `pnpm test` 全パス

## Phase 2: スパイク（不確実性の解消）
- S1 Transformers 英→日モデル: 候補（個人 ONNX 変換の opus-tatoeba-en-ja 等）の量子化サイズ、初回取得時間、1行あたり推論時間、訳質を実測する。成立条件は「現実的な取得サイズと速度で Worker + WASM が動くこと」。結果は SPEC の Open Question 1 に反映し、採用可否を本人が確定する
- S2 Chrome Translator 実測: Complementary 規模（数百〜千行）の全訳所要時間、分割呼び出しの粒度、進捗とキャンセルの効き方を測る
- 検証: 実測値を記録した短いレポートが残る

## Phase 3: Chrome Translator エンジンと翻訳フロー
- `TranslationEngine` インターフェースと Chrome 実装（availability の3状態、user gesture 起点のモデル取得、進捗、キャンセル）
- フロー制御: zip 読込 → en_US 検出 → 既存 ja_JP 読込 → 未訳抽出 → 翻訳 → 編集データ化
- 検証: ダミー zip でフローが最後まで通り、途中キャンセルでも未訳が原文で埋まる

## Phase 4: UI
- DropZone、EnginePicker（availability 表示と代替への誘導）、進捗表示
- ReviewTable: 検索、フィルタ（未訳／警告／既存）、編集、警告表示、全件確認なしでのダウンロード可
- ダウンロード生成とファイル名（ペア定義の接尾辞）
- 全文言を i18n 辞書経由にする（直書き禁止の確認を含む）
- 検証: `pnpm build`、`pnpm test`、ブラウザで一連の操作が完走する

## Phase 5: Transformers.js エンジン
- Phase 2 の S1 で採用が決まった場合のみ実施
- Worker + WASM 実装、モデル取得のサイズと進捗表示、ペア別モデル対応表にないペアは選択不可表示
- 検証: Firefox で全フローが完走する

## Phase 6: 実パック検証と仕上げ
- BSL と Complementary Reimagined で SPEC セクション9の成功基準を1つずつ確認
- ゲーム内確認（Iris で設定画面が日本語表示になること）は本人の実機確認が要る
- エラーケース確認: en_US.lang がない zip、壊れた zip、トップフォルダ形式
- 検証: 成功基準チェックリストの結果を記録する

## 担当の目安
- 仕様・分割・レビュー・検証・最終判断: Muse
- 多ファイル実装（Phase 4 の UI 一式など）: Antigravity に出す候補。その都度、量を見て Muse 直接か Antigravity かを決める
- スパイクの実測値の最終判定とゲーム内確認: 本人

## リスク
- Transformers 英→日モデルの公式 ONNX がない件: Phase 2 で先に判定し、V1 本体を巻き込まない
- 大規模パックの翻訳時間: S2 の実測次第で、分割と進捗表示の設計を Phase 3 で確定する
- PackBridge 本体との乖離: 土台はコピーであり、PackBridge 側の更新を自動追随しない。V1 では許容する
