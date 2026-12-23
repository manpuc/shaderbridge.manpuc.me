# Spec: シェーダーパック翻訳アプリ — V1

Status: approved（2026-12-08、意図確認済み・本人が仕様承認）
合意した意図: 2026-12-08 の interview で確定（成果物／使う人／理由／成功基準／制約／対象外はセクション1と10に反映）

## 1. Objective

Minecraft Java 版シェーダーパックの zip をブラウザに読み込み、`shaders/lang/en_US.lang` の設定名と説明を日本語に翻訳し、`shaders/lang/ja_JP.lang` を追加した zip をダウンロードできる、クライアント完結型 Web ツールを作る。

- 使う人: まず作者本人。自分で1本通して使えることが V1 のゴール。後で manpuc.me 系で PackBridge / mclink の兄弟サイトとして公開する（公開対応は V1 の範囲外、セクション10）
- 理由: ゲーム内のシェーダー設定が英語で分かりにくい。適用の往復なしに、日本語で読める設定画面にしたい
- 成功の定義: セクション9の Success Criteria をすべて満たすこと

前提として明示する仮定（違えば仕様承認時に直す）:
1. 翻訳元は `en_US.lang` のみ（他の言語ファイルからの翻訳はしない）
2. 翻訳対象は en_US.lang の全エントリ。`screen.*`、`option.*`、`option.*.comment`、`profile.*`、`value.*` を区別せず含める
3. 出力 zip 名は `<元のファイル名>_ja.zip`（接尾辞は翻訳先言語から決まる形にしておく）
4. UI 言語と翻訳言語ペアは V1 では日本語／英→日のみ有効化する。ただし両方とも、後から言語を追加できる土台を V1 で作る（セクション2.7）。追加言語そのものは V1 の範囲外

## 2. 機能要件

### 2.1 処理フロー

1. ユーザーがシェーダーパック zip をドラッグ&ドロップまたはファイル選択で読み込む
2. zip を展開し、`shaders/lang/en_US.lang` を探す。なければエラー表示して終了（セクション8）
3. `shaders/lang/ja_JP.lang` が既にあれば読み込む。既存訳のあるキーは翻訳対象から外し、編集画面に pre-filled で出す
4. ユーザーが翻訳エンジンを選ぶ（初期選択は Chrome Translator）。未訳エントリだけを翻訳する
5. 翻訳中は進捗（済み件数／全件数）とキャンセルボタンを表示する
6. 翻訳後、確認・編集画面で原文・訳文を一覧表示する。全件確認しなくても次へ進める
7. ダウンロードボタンで、元の zip の全ファイルに `ja_JP.lang` を追加／差し替えた zip を生成してダウンロードする

### 2.2 lang ファイルの解析と生成

- 行単位で処理し、元のファイル構造を保つ: コメント行（`#` 始まり）、空行、エントリの順序はそのまま出力に残す
- エントリは最初の `=` でキーと値に分ける。キーは翻訳しない
- PackBridge の `parseLangEntries`（Map 化してコメントと順序を落とす方式）は流用しない。新規に「行を保持するパーサ」を書く。流用できるのは考え方（BOM 除去、`\t#` 以降の行末コメント扱い）まで
- 出力 `ja_JP.lang` のキー集合は、en_US.lang のキー集合と完全一致させる（既存訳＋新規訳＋未訳時の原文フォールバックで埋める。キーを落とさない）

### 2.3 翻訳で壊さないための保護処理（両エンジン共通）

翻訳 API に渡す前に値をプレースホルダ化し、翻訳後に復元する。復元できない場合は警告として扱う（セクション2.5）。

保護対象:
- Minecraft の書式コード: `§` + 1文字（例 `§a`、`§e`、`§r`、`§l`、`§o`）
- URL（`http://` / `https://` で始まる文字列）
- リテラルの改行表現 `\n`
- 数値と単位の組は保護対象にしない（文脈で訳されるべきため）。ただし数字そのものが翻訳で欠落・変化した場合は警告対象にする

注意: Chrome Translator API には用語集やプロンプト指定の仕組みがないため、用語の統一はこの保護処理と編集画面での手直しで担う。

### 2.4 翻訳エンジン

共通インターフェースの後ろに2エンジンを置く。

```ts
interface LanguagePair {
  source: string;       // BCP 47: 'en'
  target: string;       // BCP 47: 'ja'
  sourceFile: string;   // 'en_US.lang'
  targetFile: string;   // 'ja_JP.lang'
  outputSuffix: string; // '_ja'
}

interface TranslationEngine {
  id: 'chrome-translator' | 'transformers-opus';
  availability(pair: LanguagePair): Promise<'available' | 'downloadable' | 'unavailable'>;
  translate(texts: string[], pair: LanguagePair, onProgress: (done: number, total: number) => void): Promise<string[]>;
}
```

言語ペアはコードに直書きせず、ペア定義表（`lib/lang/pairs.ts`）で管理する。V1 で有効化するのは英→日の1ペアのみ。Chrome Translator はペア表の追加だけで広げられる。Transformers.js はペアごとにモデル対応表への追記も必要で、対応表にないペアでは選べない表示にする。

Chrome Translator（本命・初期選択）:
- `Translator.availability({ sourceLanguage: 'en', targetLanguage: 'ja' })` で状態を確認する
- `downloadable` の場合は、ユーザーのクリック（user gesture）を起点に `Translator.create(...)` を呼び、ダウンロード進捗を表示する
- `unavailable`（Firefox / Safari / モバイル等）の場合は、その旨と代替エンジンへの誘導を表示する。自動で代替エンジンを開始はしない
- 対応環境: Chrome 138+ デスクトップ、Edge 148+

Transformers.js + Opus-MT（代替）:
- Web Worker 内で実行し、UI スレッドを塞がない。推論は WASM を基本とする（WebGPU は翻訳パイプラインで不安定な報告があるため使わない）
- モデル取得時はサイズと進捗を表示し、ユーザーが明示的に開始した場合だけダウンロードする
- モデル特定は未確定（セクション11の Open Question 1）。英→日の素のモデルは Helsinki-NLP/opus-tatoeba-en-ja で、Transformers.js 用の公式 ONNX 変換（Xenova 名義）は確認できていない。個人による ONNX 変換の公開はあるが、量子化サイズと保守状況の検証が要る

### 2.5 確認・編集画面

- 一覧: キー、原文、訳文（編集可能なテキスト入力）。既存訳は「既存」、新規訳は「新規」と区別できる表示にする
- 検索（キー・原文・訳文）とフィルタ（未訳／警告あり／既存訳）ができる
- 警告: 保護対象の復元失敗、原文にあった数字の欠落、訳文が空、のいずれかに当たる行に警告を付ける
- 編集内容はその場で保持され、ダウンロードされる `ja_JP.lang` に反映される
- 全件の確認を強制しない。警告が残っていてもダウンロードは可能（警告件数はボタン付近に表示する）

### 2.6 多言語化の土台（V1 で作るのは土台のみ）

UI の多言語化:
- PackBridge の i18n 構造をそのまま採用する: `lib/i18n/config.ts`（対応言語の定数と型）、`types.ts`（文言の型 `Translation`）、言語ごとの辞書ファイル、`index.ts`（辞書の集約と取得関数）
- V1 で用意する辞書は `ja.ts` のみ。ただしコンポーネントやページに日本語文言を直書きせず、全ての表示文言を辞書経由にする
- 言語の追加は「辞書ファイルを1つ足し、config と index に登録する」だけで完結する状態にする。ルーティング（`[...lang]` 形式）も PackBridge／mclink と同じ形に寄せ、公開時に URL 設計を変えずに済むようにする。V1 では LangToggle は表示しない

翻訳言語ペアの追加:
- セクション2.4のペア定義表が唯一の追加場所になるよう、翻訳元／先ファイル名、出力接尾辞、既存訳ファイルの探索をすべてペア定義から導く
- 既存訳の扱い（残して未訳だけ訳す）や保護処理はペアに依存しない共通処理とする

### 2.7 zip の入出力

- zip の読み書きには `fflate` を使う（PackBridge と同じ）
- `shaders/lang/ja_JP.lang` 以外のファイルはバイト単位でそのままコピーする。画像・GLSL 等を再圧縮や変換で劣化させない
- zip の先頭にトップフォルダが1つ挟まっている形式（`<pack名>/shaders/...`）でも、`shaders/lang/en_US.lang` の位置を検出して処理できること。その場合 ja_JP.lang は同じ階層に置く

## 3. Tech Stack

PackBridge（packbridge-fix、v1.6.10）と mclink の構成を土台にする。

- Astro（PackBridge 側の現行メジャーに合わせる）+ React 19 + TypeScript、静的出力
- パッケージマネージャ: pnpm（リポジトリ規則: npm / yarn は使わない）
- 主要依存: `fflate`、 `lucide-react`、`@astrojs/react`、`@astrojs/sitemap`（公開時に有効化）
- 翻訳: Chrome Translator API（ブラウザ組み込み）、Transformers.js（`@huggingface/transformers`、Worker + WASM）
- テスト: Vitest（PackBridge と同じ）
- デザイン／構造の流用元: PackBridge / mclink の `Layout.astro`、`Footer.astro`、`ThemeToggle`、`LangToggle`、`IntroAccordion`、`global.css` の CSS 変数（ライト／ダーク）、`DropZone` と `useFileDrop`
  - V1 では LangToggle の表示と多言語ページは入れない（日本語のみ）。ただし i18n の辞書構造（セクション2.6）は V1 から入れる

## 4. Commands

```bash
pnpm dev       # 開発サーバ
pnpm build     # 本番ビルド（静的出力）
pnpm preview   # ビルド結果の確認
pnpm test      # Vitest 実行
```

## 5. Project Structure

```
src/
  layouts/Layout.astro        # PackBridge から流用
  components/
    Footer.astro              # 流用
    ThemeToggle.tsx           # 流用
    IntroAccordion.tsx        # 流用
    translator/
      DropZone.tsx            # PackBridge の DropZone を土台に改修
      EnginePicker.tsx        # エンジン選択と availability 表示
      ReviewTable.tsx         # 確認・編集画面
      TranslatorApp.tsx       # 状態管理と画面遷移
  hooks/useFileDrop.ts        # 流用
  lib/
    i18n/config.ts            # 対応言語の定数と型（PackBridge 構造）
    i18n/types.ts             # 文言の型
    i18n/ja.ts                # V1 は日本語辞書のみ
    i18n/index.ts             # 辞書の集約と取得関数
    lang/pairs.ts             # 翻訳言語ペア定義表（V1 は英→日のみ有効化）
    lang/parse.ts             # 行保持パーサとシリアライザ
    lang/protect.ts           # 書式コード等の保護・復元と警告判定
    lang/merge.ts             # 既存訳マージと未訳キー抽出
    translate/engine.ts       # TranslationEngine インターフェースと未実装スタブ
    translate/chrome.ts       # Chrome Translator 実装
    translate/flow.ts         # 翻訳フロー制御（読込→翻訳→編集→出力）
    pack/zip.ts               # fflate による読み書き
    **/*.test.ts              # Vitest 単体テスト（各モジュールと co-locate）
  pages/index.astro           # 日本語のみ（V1）
  styles/global.css           # PackBridge から流用
```
※ `translate/worker-client.ts` / `translate/translate.worker.ts`（Transformers.js 実装）は V1 では未実装（セクション11参照）。

## 6. Code Style

- TypeScript strict。翻訳エンジンの差異はインターフェースの後ろに隠し、UI 側はエンジン固有 API を知らない
- 命名: ファイルは PackBridge の慣例（コンポーネントは PascalCase、lib は kebab-case）に合わせる
- コメントは「なぜ」だけを書く。処理の逐語説明は書かない

## 7. Testing Strategy

単体テスト（Vitest）:
- lang パーサ: コメント行・空行・順序の保持、値に `=` を含む行、行末コメント、BOM 付きファイル
- 保護処理: `§` コード、URL、`\n` を含む値の往復（保護→ダミー翻訳→復元）で原文の保護対象が完全に戻ること
- 既存訳マージ: 既存キー集合と新規訳の合成で、出力のキー集合が en_US と一致すること
- zip: ja_JP.lang 以外のファイルがバイト一致で出力されること、トップフォルダ形式の検出
- 多言語の土台: i18n 辞書のキー完全性（型で担保し、欠けがあればビルドで落ちること）、ペア定義から翻訳元／先ファイル名と出力接尾辞が一意に導けること

手動検証:
- 実パック2本（BSL、Complementary Reimagined）で全フローが完了し、生成パックを Iris で読み込んで設定画面が日本語表示になること
- Chrome で両エンジン、Firefox で Transformers.js エンジンが動くこと

## 8. エラー処理

- zip でない／展開できない: その旨を表示し、再選択できる状態に戻る
- `en_US.lang` がない: 「翻訳元の英語ファイルが見つかりません」と表示して終了する。推測で他のファイルを訳さない
- 翻訳エンジンが両方とも使えない: 理由（ブラウザ非対応／モデル取得失敗）を分けて表示する
- 翻訳が途中で失敗・キャンセルされた: 済んだ分は編集画面に渡し、未訳は原文のまま出力できるようにする（キーを落とさない原則の維持）

## 9. Success Criteria

1. BSL と Complementary Reimagined の zip を読み込み、エラーなく `ja_JP.lang` 入りの zip がダウンロードできる
2. 出力 `ja_JP.lang` のキー集合が入力 `en_US.lang` と完全一致し、コメント行と空行と順序が保たれている
3. 原文に含まれる `§` コードと URL が、出力で欠落・変化していない（自動テストで検証）
4. 既存 `ja_JP.lang` があるパックでは、既存訳がそのまま残り、未訳キーだけが新規翻訳される
5. `ja_JP.lang` 以外のファイルは入力 zip とバイト一致する
6. 生成したパックを Iris で読み込み、シェーダー設定画面が日本語で表示される
7. Chrome では Chrome Translator が初期選択され、Firefox では unavailable 表示から Transformers.js へ誘導される
8. zip の内容がサーバーへ送信されない（ネットワーク送信はモデル取得のみ）
9. 多言語化の土台: 表示文言が全て i18n 辞書経由で、コンポーネントへの文言直書きがない。新しい UI 言語は辞書ファイル追加と登録だけで足せる。新しい翻訳言語ペアはペア定義表（と Transformers.js の場合はモデル対応表）への追加だけで足せる

## 10. Out of Scope (Deferred)

- Mod 翻訳: V2。出力形式が違うため分離する。V2 の出力方針（2026-12-08 決定）: リソースパック生成（en_us.json → ja_jp.json）を本線とし、jar 直編集（改変 jar のダウンロード）も上級者向けオプションとして選べるようにする。なおシェーダー側は、Iris が言語ファイルを選択中シェーダーパック内からしか読まないためリソースパック形式は成立せず、直編集 zip が唯一の方式。第2の選択肢として ja_JP.lang 単体ダウンロード（フォルダ形式パック用）を追加候補とする
- `shaders.properties` 等に直書きされた文字列の翻訳: 対応しない。lang 方式のパックだけが対象
- 公開対応一式: guide / faq / terms ページ、sitemap と SEO、アナリティクス、独自ドメイン公開: 公開時に別途仕様を切る
- 追加言語そのもの: 日本語以外の UI 辞書と、英→日以外の翻訳言語ペアの有効化は V1 の範囲外。追加できる土台までが V1（セクション2.6）
- WebGPU プレビューや設定値の編集（元の WebGPU チューナー案）: 採用しないことが決定済み
- 翻訳メモリ、用語集の編集 UI: V1 では入れない（保護処理と手直しで代替）

## 11. Open Questions

1. ~~Transformers.js 用の英→日モデルの特定~~ 解決済み（2026-12-08）: スパイク S1 の結果、Opus-MT 系は不採用（Kadonox/opus-tatoeba-en-ja-onnx q8 で 252.6MB、短い設定ラベルの誤訳多数）。V1 は Chrome Translator のみとし、Transformers.js 実装（Phase 5）は行わない。エンジン接口と未実装スタブは残し、Firefox 対応が必要になった時点で M2M100 等で再スパイクする。詳細は tasks/spike-transformers.md
2. 大規模パック（Complementary は数百〜千行規模）での Chrome Translator の所要時間と、分割呼び出しの粒度: 実測してから進捗表示とキャンセルの粒度を決める
3. ~~公開時のサイト名とサブドメイン~~ 解決済み（2026-12-08）: 製品名 ShaderBridge、サブドメイン shaderbridge.manpuc.me、リポジトリ名も同名とする

## 12. Boundaries

- Always: 変更前にテストを書く対象（パーサ・保護処理・マージ）を先にテストで固定する。コミット前に `pnpm build` と `pnpm test` を通す
- Ask first: 依存パッケージの追加（特に Transformers.js 本体とモデル配信元）、モデル選定の確定、公開に関する一切
- Never: zip の内容をサーバーへ送る実装を入れない。元のパックファイル（ja_JP.lang 以外）を書き換えない。未訳キーを黙って落とさない
