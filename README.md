# ShaderBridge (`shaderbridge.manpuc.me`)

Minecraft Java 版シェーダーパックの `.zip` をブラウザ内で読み込み、`shaders/lang/en_US.lang` の設定名と説明を日本語化して `shaders/lang/ja_JP.lang` を追加・差し替えた `<元のファイル名>_ja.zip` を生成するクライアント完結型 Web ツールです。パック内のファイルはサーバーへ送信されません。

## 対応言語

- **UI 言語**: 日本語（`ja`）のみ（`src/lib/i18n/config.ts`）
- **翻訳言語ペア**: 英語（`en_US.lang`）→ 日本語（`ja_JP.lang`）のみ（`src/lib/lang/pairs.ts`）

## 必要環境

- **利用環境**: ブラウザ組み込み Chrome Translator API 対応ブラウザ（デスクトップ版 Chrome 138+ / Edge 148+）
  - Transformers.js エンジンは V1 では未実装スタブ（利用不可表示）です。検証結果は [`tasks/spike-transformers.md`](tasks/spike-transformers.md) を参照してください。
- **開発環境**: Node.js 22.23.4 以上と `pnpm`（`packageManager: pnpm@10.32.1`）
  - このリポジトリでは `pnpm` のみを使用します（`npm` / `yarn` は使用しません）。

## 使い方

### 画面操作

1. シェーダーパックの `.zip` ファイルをドラッグ＆ドロップまたはファイル選択で読み込みます（先頭にトップフォルダがある形式や大文字小文字混在の `en_US.lang` / `ja_JP.lang` も検出します）。
2. `en_US.lang` と既存の `ja_JP.lang`（存在する場合）が自動検出され、総エントリ数・既存訳数・未訳数が表示されます。
3. 必要に応じて言語パックを取得し、翻訳を開始します。既存訳があるキーは翻訳対象から外れ、未訳キーのみ翻訳されます。
4. 途中キャンセルやエラーが発生した場合も、翻訳済みの項目を保持し、未訳項目は原文で補完されます（キーは欠落しません）。
5. 確認・編集画面で検索・フィルタ・警告確認を行い、必要に応じて訳文を編集してから `<元のファイル名>_ja.zip` をダウンロードします。

### ローカル開発

```bash
pnpm install
pnpm dev
```

## スクリプト一覧

`package.json` に定義されているスクリプト:

| コマンド | 内容 |
| --- | --- |
| `pnpm dev` | 開発サーバを起動（`astro dev`） |
| `pnpm build` | 本番用静的ビルドを実行（`astro build`） |
| `pnpm preview` | ビルド結果を確認（`astro preview`） |
| `pnpm test` | 単体テストを実行（`vitest run`） |
| `pnpm astro` | Astro CLI を実行（`astro`） |

※ 型チェック（`tsc --noEmit`）や lint 用のスクリプトは `package.json` に未定義です。型チェックは `pnpm exec tsc --noEmit` で実行できます。

## 制限事項

- 翻訳元は `shaders/lang/en_US.lang` のみです（`shaders.properties` への直書き文字列や Mod 翻訳は対象外）。
- Chrome Translator API 非対応ブラウザ（Firefox / Safari / モバイル等）では新規翻訳を実行できません（全件に既存訳があるパックの確認・編集・書き出しは可能です）。
- 翻訳時の保護対象は Minecraft の書式コード（`§` + 1文字）、URL（`http://` / `https://`）、リテラル改行（`\n`）です。保護対象の復元失敗・原文の数値欠落・空訳は警告として表示されます。
- 空文字・空白のみ・保護トークンのみの値、およびクレジット用サブキー（`ABOUT.*`）は誤訳や破損を防ぐため翻訳エンジンへ送らず原文のまま保持します。
- `shaders/lang/ja_JP.lang` 以外のパック内ファイルはバイト単位でそのまま保持します。
- コメント行・空行・エントリ順序・値内の `=`・タブ区切りの行末コメント（`\t#`）および BOM / 改行コード（CRLF / LF）は保持されます。
