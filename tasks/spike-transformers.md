# スパイク S1: Transformers.js 英→日モデルの実測（Task 2-1）

実施日: 2026-12-08
環境: Node v24.22.1、`@huggingface/transformers` 4.3.2、ONNX Runtime（Node ネイティブ実行）。検証用 VM（共有 CPU 約1.5コア / RAM 約6GB）。ブラウザ WASM ではないため、ブラウザ実測では推論はさらに遅くなる前提で読むこと。
実験コード: `~/workspace/shader-translator-spike/spike.mjs`、生結果: `result.json`（Kadonox）/ `result-xenova.json`（Xenova）

## 候補モデルの存在確認

| 候補 | 存在 | 備考 |
|---|---|---|
| `Xenova/opus-mt-en-ja` | なし（HF API が返さない） | SPEC の Open Question 1 の前提どおり、公式変換は存在しない |
| `Kadonox/opus-tatoeba-en-ja-onnx` | あり | 個人変換。`transformers.js` タグ付き、Marian 構成、Apache-2.0。ベースは Helsinki-NLP/opus-tatoeba-en-ja（Tatoeba コーパス主体）。リポジトリ全体の使用容量は約4.2GB（全バリアント合計）で、保守は単発公開（2026-04 作成、likes 0、downloads 153） |
| `Xenova/opus-mt-en-jap` | あり | Xenova 公式変換。ベースは Helsinki-NLP/opus-mt-en-jap（OPUS-MT 本流の英→日。旧言語コード `jap`）。q4 / int8 / quantized 等のバリアントが揃う |

## 実測結果

### 候補A: Kadonox/opus-tatoeba-en-ja-onnx（dtype: q8）

- ダウンロードサイズ（実測、キャッシュ実容量）: **合計 252.6 MB**
  - `decoder_model_merged_quantized.onnx`: 193.3 MB
  - `encoder_model_quantized.onnx`: 52.9 MB
  - `tokenizer.json`: 6.5 MB、他 config 類は微小
  - q8 を指定してもデコーダが 193MB あり、量子化による縮小が効いていない。「数十MBで配れる」という想定は崩れた
- コールドロード（ダウンロード＋初期化）: **54.5 秒**（この VM の回線・CPU 条件）
- 初回推論: 413 ms
- ウォーム推論（19行、1行ずつ）: **平均 419 ms/行**（最小 98 ms、最大 1,590 ms＝長文コメント行）
- 規模換算: 1,000 行のパックで Node ネイティブでも約7分。ブラウザ WASM は一般にこの2〜4倍 → **15〜30分級**。進捗表示前提でも代替エンジンの体験としては重い

### 候補B: Xenova/opus-mt-en-jap（dtype: q8）

- ダウンロードサイズ: **合計 約99.0 MB**（decoder merged quantized 50.6 MB + encoder quantized 43.3 MB + tokenizer 5.1 MB）。サイズだけなら候補Aよりはるかに良い
- コールドロード: 24.3 秒
- **しかし出力が全面的に文字化け級に崩壊**（下表参照）。`@huggingface/transformers` 4.3.2 のデフォルト pipeline 設定では tokenizer / vocab の整合が取れていないとみられ、そのままでは使用不能。v3 系への固定や tokenizer 個別調整で直る可能性はあるが、未検証の追加調査が必要

## 訳質（原文 → 出力）

### 候補A: Kadonox/opus-tatoeba-en-ja-onnx

| 原文 | 出力 | 判定 |
|---|---|---|
| Shadow Quality | シャドウ品質 | ○ |
| Enable Volumetric Fog | 音量ファクトリを有効にする | ×（volume を音量、fog が消えた） |
| Bloom Strength | 語彙の強さ | ×（bloom を語彙と誤訳） |
| Cloud Shadows | 雲の影 | ○ |
| Water Reflection Quality | 水 の 反射 の 質 | △（意味は通るが不自然） |
| Sun Path Rotation | 太陽パス回転 | △ |
| Ambient Occlusion Strength | 指数関数 | ×（全く別の語） |
| Render Distance | 半径の配置 | × |
| Fog Density | 霧の密度 | ○ |
| Enable Waving Foliage | 書き込みのフルートを有効にする | × |
| Motion Blur Strength | 静止 力 | ×（意味が反転に近い） |
| Chromatic Aberration | クロマチンの調整 | ×（色収差ではない） |
| Vignette Intensity | 口径 | × |
| Exposure | 再生 | × |
| Tone Mapping Curve | 曲線の曲線 | × |
| Shadow Resolution: 2048 | 影の解像度: 2048 | ○（数字は保持） |
| Anisotropic Filtering: 16x | AnisoProfilter: 16x | ×（造語化、数字は保持） |
| Fog Start: 0.5 | 霧の開始: 0.5 | ○ |
| Wave Height: 1.0 m | 波の高さ: 1.0 メートル | ○ |
| This option controls how detailed shadows appear in the distance. Higher values look better but cost more performance. | このオプションは、距離に暗い影の詳細な描画をコントロールします。値が高く見えるが、パフォーマンスが高くなります。 | △（大意は通るが「cost more performance」が「パフォーマンスが高くなります」と意味反転） |

短い項目名19件中、○は6件、△3件、×10件。**このアプリの主対象である「設定項目名」で過半数が誤訳**になる。Tatoeba（文単位の対訳）で学習したモデルが、名詞句のラベルに弱いという想定どおりの結果。数字・単位の保持は良好。

### 候補B: Xenova/opus-mt-en-jap

全行で日本語として成立しない出力（例: Shadow Quality → 「キナ, ベテカ よ,」、Fog Density → 「黄二本イ, 持って行った.」）。長文でも意味を成さない。現行ライブラリのデフォルトでは判定以前に使用不能。

## 判定

**不採用（reject）** — Opus-MT 系は V1 の代替エンジンにしない。

理由:
1. 訳質: 動く候補Aでも項目名の誤訳率が過半数。設定画面の項目名が誤訳されると、読めないどころか誤解を招き、ツールの目的（英語設定を日本語で正しく読む）に反する
2. サイズ: 候補Aは q8 でも 252.6 MB。候補Bは 99 MB だが現行 Transformers.js で出力が崩壊し、追加検証なしに採用できない
3. 速度: ウォームでも約0.42秒/行（Node ネイティブ）。大規模パックではブラウザ WASM で15〜30分級が見込まれる

## 推奨

- **V1 は Chrome Translator 単独で出す**（SPEC はこの形でも成立する。Transformers エンジンは EnginePicker で unavailable 表示のまま）。Firefox / Safari では「Chrome 系ブラウザで開いてください」の案内に留める
- エンジンインターフェースとペア定義表は既に実装済みなので、将来の差し替えコストは小さいまま残る
- 代替を再検討するなら M2M100（Xenova/m2m100_418M）や NLLB-200 distilled が候補だが、いずれも量子化で数百MB級と Opus-MT より重く、短いラベルへの弱さも同系統の懸念がある。**Firefox 対応が公開後の実需として出てきた時点で、別スパイクを切るのが妥当**で、V1 のブロッカーにはしない
- SPEC Open Question 1 は「Opus-MT は実測の結果不採用。V1 は Chrome 単独、代替エンジンは将来スパイクで再検討」と更新して閉じることを提案する（更新は本人の承認後）
