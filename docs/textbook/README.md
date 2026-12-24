# 計算センター運営テキストブック

`Mulka2 / JOY2Mulka による計算センター運営テキストブック`（日本語・A4・134 ページ）の
LaTeX ソースです。

## フォルダ構成

```
docs/textbook/
├── main.pdf          本編（134 ページ）
├── practice.pdf      練習会版（24 ページ）
├── minimal.pdf       練習会 最小手順シート（A4 表裏 1 枚）
├── tex/              LaTeX ソース
├── image/            画像
└── tmp/              ビルドの中間ファイル（.aux / .log / .out / .toc）
```

PDF は 3 つとも textbook 直下に置きます。ソースは `tex/`、画像は `image/` です。
`.aux` などの中間ファイルは `tmp/` に出します（`tmp/` は追跡対象外です）。

### `tex/`

| ファイル | 内容 |
|---|---|
| `main.tex` | 本編。プリアンブル（体裁・ボックス・タグ・TikZ スタイル）と各部の読み込み |
| `map.tex` | 巻頭「全 Step 早見表」 |
| `lookup.tex` | 巻末「逆引き」（やりたいこと・起きたことから Step を引く） |
| `part0.tex` 〜 `part7.tex` | 本編の本文 |
| `practice.tex` | 練習会版（自己完結。プリアンブルも持つ） |
| `minimal.tex` | 最小手順シート（自己完結） |

### `image/`

| フォルダ | 内容 | 追跡 |
|---|---|---|
| `image/joy2mulka/` | JOY2Mulka の画面 13 点 | する |
| `image/own/` | 自分たちで撮影した Mulka2 の画面 19 点と SI Config+ の画面 2 点 | する |

## 成果物

用途に応じて 3 つに分けています。

| ファイル | 内容 |
|---|---|
| `main.pdf` | 本編・完成版 PDF（134 ページ） |
| `practice.pdf` | **練習会版**（24 ページ）。練習会に必要な範囲だけを、本編と同じ細かさで書いたもの |
| `minimal.pdf` | **練習会 最小手順シート**（A4 表裏 1 枚）。当日持ち歩き用 |

## 構成

| 部 | 内容 |
|---|---|
| 第 0 部 | 計センとは（仕事の範囲・他パートとの受け渡し・EMIT/SI/SIAC の違い・計時精度） |
| 第 1 部 | 事前準備（Step 1〜16）。2 系統に分けた構成 |
| 第 2 部 | 前日準備（Step 17〜21） |
| 第 3 部 | 当日運営（Step 22〜37） |
| 第 4 部 | 事後処理（Step 38〜43） |
| 第 5 部 | 用途別の運営パターン（ランキング対象大会・公認大会／練習会・フリースタート／リレー／スプリント／複数日／計センを 2 か所に分ける） |
| 第 6 部 | 逆引き索引 |
| 第 7 部 | 用語集＋ソフトウェア・資料の入手先 |

チェックリストの章（旧・第 6 部 CL-1〜CL-8）は削除しました。
各 Step の `Done`（「できた」の判断基準）と、Step 37 の当日トラブル対応一覧、
巻末の逆引きが同じ役割を果たします。

第 1 部の 2 系統：

- 準備 1 = Mulka2 のイベントの準備（Step 2〜8）
- 準備 2 = エントリーリストの整形（Step 9〜13）
- 合流 = レンタルカード割り当て・実機照合（Step 14〜15）

巻頭に「全 Step 早見表」、巻末に「逆引き」があります。
分量が多いので、通読は最初の 1 回だけを想定し、以後は早見表と逆引きから引く構成です。

図解は TikZ で自作しました（32 点）。ほかに、自分たちで撮影した画面が 32 点あります
（Mulka2 18・SI Config+ 2・JOY2Mulka 12）。
本文の例に出てくる人名・所属・カード番号・ゼッケン番号・時刻は、すべて架空のダミーデータです。
画像の撮り方と置き場所は「画像について」を見てください。

## ビルド

LuaLaTeX が必要です（`ltjsbook` / `luatexja-ruby` / `tikz` / `tcolorbox` / `longtable` / `booktabs`）。

**`tex/` の中で実行し、出力先を `../tmp` にします。** できた PDF は textbook 直下へコピーします。目次と相互参照のため、どれも 2 回ずつ実行します。

```bash
cd docs/textbook/tex
lualatex -output-directory=../tmp main.tex
lualatex -output-directory=../tmp main.tex   # 目次・相互参照のため 2 回
lualatex -output-directory=../tmp practice.tex
lualatex -output-directory=../tmp minimal.tex
cp ../tmp/main.pdf ../tmp/practice.pdf ../tmp/minimal.pdf ..
```

`tex/` から実行するのは、`\input{part0}` と `\graphicspath{{../image/}}` が
カレントディレクトリを基準に探されるためです。textbook 直下から
`lualatex tex/main.tex` を実行すると、`\input` のファイルが見つかりません。

## 編集するときの約束

- Step は `\Step{タイトル}{タグ}` で書きます。番号は自動で付くので、
  Step を挿入すると以降の番号がずれます。本文中の「Step 28 参照」のような
  相互参照も直します（`perl -i -pe 's/Step (\d+)/.../ge'` でまとめて直せます）。
- 各 Step は `Goal` → 手順 → `Done` → `Fail`（つまずきやすいところ）の 4 ブロックで書きます。
  第 5 部は Step ではなく大会の種類ごとなので、`GoalC` を使います。
- **JOY2Mulka の操作は `J2M` 環境**（青いボックス「JOY2Mulka を使う場合」）で
  該当 Step の中に置きます。独立した章にはしません。
- タグは `\tSI` `\tEMIT` `\tSIAC` `\tRANK` `\tPRAC` `\tRELAY` `\tALL` です。
- 表の段落列は `p{}` ではなく `P{}`（左揃え）を使います。和文が間延びしません。
- 第 5 部の「標準との違い」表は `PatTable` 環境（ページをまたげる longtable）で書きます。
- メニュー名が不確かなときは `\ver`（「画面の表記はバージョンによって違います」）を添えます。

### 文体

- 本文・手順・注・図の説明は、です・ます調で書きます。手順は「〜します」「〜してください」にします。
  見出し、表の短い項目、ボタン名、メニュー名、ファイル名は、そのままでかまいません。表の中でも、文になっているものはです・ます調にします。
- 誰が、どの画面で、何をするかを書きます。1 つの手順に 1 つの操作だけを書きます。
- `必ず` `絶対に` は、守らないと記録がなくなるなど、本当に必要なところだけに使います。
- 1 つのものは 1 つの呼び方にします（タイムスタート、メインウインドウ、全コントロール図、Eカード、メイン PC）。
- 失敗の話は、起きることと対処の順に書きます。

### スクリプトで一括置換するときの注意

- **Bash のヒアドキュメント**（`cat >> file <<'EOF'`）は、環境によって
  `\\`（TikZ の改行）を `\` に変えてしまいます。追記と置換は Write/Edit か、
  パターンに `\\` を含めない perl で行います。
- **perl の区切り文字に `|` を使いません。** Markdown の表や LaTeX の
  `\multicolumn` に含まれる `|` とぶつかります（この README を一度壊しました）。
- **全角記号を挟んだ `\quad／\quad` は `Undefined control sequence` になる**ことがあります。
  区切りに全角記号を使わず、`\\` で改行するか、半角の区切りにします（`minimal.tex` で起きました）。
  この環境の bash から perl へ渡す全角文字は化けるので、
  全角を含む置換は Edit ツールで行います。

## JOY2Mulka の操作をどこに書いたか

各 Step の `J2M` ボックスに書いています。対応は次のとおりです。

| JOY2Mulka の画面 | 書いてある場所 |
|---|---|
| メニュー（3 モード） | Step 2（機材と消耗品） |
| Step 0 アップロード・大会設定・出力モード | Step 9（エントリーリストの整形） |
| Step 3 JOA競技者番号（自動取得は使えないことの説明） | Step 9 |
| ゼッケン番号の計算式 | Step 10（ゼッケン番号の設計） |
| Step 1 クラス分割／Step 2 レーン配置 | Step 11（レーン割） |
| Step 3 制約設定／Step 4 生成・確かめるところの知らせ | Step 12（シャッフル） |
| Step 3 テンプレート／Done ダウンロード／スタートリストの修正／スタートリストの更新 | Step 13（スタートリスト 4 種） |
| スタートリストの更新（レンタルカードの番号を入れる） | Step 14（レンタルカードの割り当て） |
| スタートリストの修正（当日版の作り直し） | Step 28（当日版のリストを配る） |
| 練習会モード | 第 5 部 5.2（練習会・フリースタート） |

## サンプルデータ

本文から URL で参照しているサンプルは、リポジトリの `sample/` に置いてあります。
一覧は [`sample/README.md`](../../sample/README.md) にあります。

| フォルダ | 内容 | 参照している場所 |
|---|---|---|
| `sample/normal/` | `Course.csv` / `Class.csv` / `Startlist.csv` | Step 5・6・10・13 |
| `sample/relay/` | `RelayClass.csv` / `RelayTeam.csv` / `Startlist.csv` / `Course.csv` | 第 5 部 5.3 |
| `sample/role/` | 役職別スタートリスト 7 種（`.csv` と `.tex`） | Step 13 |

`sample/role/` は、`sample/normal/Startlist.csv` から JOY2Mulka が出力したものです。
`.tex` は `lualatex` でそのままコンパイルできます。

**`normal/` と `relay/` の CSV は UTF-8（BOM 付き）・CRLF。**
イベントマネージャに入れる CSV はこの形式にします（本文では Step 5 の `Key` ボックス）。
当日にメインウインドウの【スタートリスト追加/差しかえ】で読み込む CSV だけは Shift_JIS にします。Mulka2 から出したリストの、変える人の行だけを読み込みます（Step 27）。詳しくは `sample/README.md` にあります。

## ソフトウェアの入手先

第 7 部（用語集）の末尾に「ソフトウェア・資料の入手先」の表があります。
URL を変えたときは、そこも直します。載せているのは、Mulka2・ラップセンター・SI Config+・
SI システム運営マニュアル・JOY2Mulka・JOA 競技者番号／ランキング・日本標準時です。

## 画像について

### JOY2Mulka

`image/joy2mulka/` に実画面 13 点。`docs/manual/img/` の同じ名前のファイルと同じものです。
デスクトップ版を起動し、作成の画面は `sample/sample_entrylist.csv`、
修正の画面は `sample/Competition2024/` の中身を ZIP にしたもの、更新の画面（サイトだけ）は `sample/Competition2024/Startlist.csv` を読み込んで撮影しました。どちらも匿名データです。

アプリの画面が変わったら、両方のフォルダを同じファイル名で差し替えます。
`docs/manual/img/tpl_*.png` は、架空の 90 人を読み込み、4 種類のテンプレートで出力した PDF の 1 ページ目です。

### Mulka2 と SI Config+

`image/own/` に 21 点あります。**すべて自分たちで撮影した画面**で、写っているデータは架空です。
元の画像は `docs/site/img/` にあります。

| ファイル名 | 画面 | 本編 | 練習会版 |
|---|---|---|---|
| `mulka-event-new.png` | イベント新規作成 | Step 4 | P3 |
| `mulka-edit-class-course.png` | クラス/コースとドロップ枠 | Step 5 | P4 |
| `mulka-control-time.png` | コントロール設定（タイムスタート） | Step 6 | |
| `mulka-control-liftup.png` | コントロール設定（リフトアップ/パンチスタート） | | P5 |
| `siconfig-home.png` | SI Config+ の起動画面 | Step 8 | |
| `siconfig-time.png` | SI Config+ の【時刻】 | Step 8 | |
| `mulka-edit-entry.png` | エントリーリスト | Step 13 | |
| `mulka-edit-card.png` | カード割り当て | Step 14 | |
| `mulka-comm-server-dialog.png` | 接続（サーバモード） | Step 23 | |
| `mulka-comm-server.png` | 通信マネージャ（メイン PC） | Step 23 | |
| `mulka-comm-client-dialog.png` | 接続（クライアントモード） | Step 23 | |
| `mulka-comm-client.png` | 通信マネージャ（サブ PC） | Step 23 | |
| `mulka-comm-connected.png` | 通信マネージャ（つながったあとのメイン PC） | Step 23 | |
| `mulka-record-late.png` | 記録変更・遅刻対応 | Step 27 | |
| `mulka-record-finish-time.png` | 記録変更・遅刻対応（フィニッシュ時刻を入れたところ） | Step 32 | |
| `mulka-runner-info.png` | 競技者情報 | Step 27 | |
| `mulka-start-bulk-change.png` | スタート時刻一括変更 | Step 27 | |
| `mulka-startlist-replace.png` | スタートリスト追加/差しかえ | Step 27 | |
| `mulka-emit-read.png` | Ｅカード読み取り（画面の上部だけを切り抜き） | Step 30 | P10 |
| `mulka-relay-main.png` | リレーのメインウインドウ | 第 5 部 5.3 | |
| `mulka-relay-error.png` | リレーのデータエラー | 第 5 部 5.3 | |

本文では次のマクロで貼ります。撮影のことわり書きは自動で付きます。

- `\mshot[幅]{ファイル名}{説明}` … 「Mulka2 Ver.2.30a の画面を本書で撮影（データは架空）」（Mulka2 へのリンク付き）
- `\sishot[幅]{ファイル名}{説明}` … 「SPORTident Config+ v2.12.0 の画面を本書で撮影（機材は未接続）」（メーカーへのリンク付き）
- `\shot[幅]{joy2mulka/ファイル名}{説明}` … 「JOY2Mulka の画面を本書で撮影（データは架空）」（リポジトリへのリンク付き）

別のバージョンで撮り直したら、マクロの中のバージョンと、第 7 部の「図版について」も直します。

**他人の資料の画像は使いません。** 機材をつながないと出ない画面（カードの読み取り結果、
ステーションの設定、ペナレポート、NO ACTIVATE など）は図を載せず、
`\manref{URL}{表示名}` で元の資料へリンクしています。機材を借りられたら撮影して足します。

### .gitignore

以前の版は、公式マニュアルなどから取った画像を `image/mulka2/` と `image/siconfig/` に置いていました。
いまは使っていません。手元に残っていても公開しないように、追跡対象外のままにしています。
`tmp/` も `.gitkeep` 以外は追跡しません。

## 練習会版（`tex/practice.tex`）

練習会・フリースタート専用の版です（24 ページ）。
本編とは別の LaTeX ファイルで、プリアンブルも中にあります。

- 想定：参加者 100 名以下／PC 1 台／スタート時刻を決めない／当日申込が中心
- 本編と同じ細かさで書きます。Step は P1〜P19 で、各 Step は
  `Goal` → 手順 → `Done` → `Fail` の 4 ブロックをそろえます
- 構成：計センがやること → 全 Step 早見表 → 前日まで（P1〜P7）→ 当日（P8〜P16）
  → 終わったあと（P17〜P19）→ トラブル初動カード → 逆引き
- タグは `\tALL` `\tSI` `\tEMIT` `\tSIAC`。Step の書式は `\Step[タグ]{タイトル}`
  （本編の `\Step{タイトル}{タグ}` とは引数の順が違います。タグを省くと `\tALL` になります）
- JOY2Mulka の操作は本編と同じく `J2M` ボックスに置きます（P6）
- チェックリストの節は削除しました。各 Step の `Done` が同じ役割を果たします

本編の Step 番号を変更した場合は、`practice.tex` 内の参照も確認します。

## 最小手順シート（`tex/minimal.tex`）

当日に机へ置く A4 表裏 1 枚です。練習会版から、
持っていくもの・前日まで・当日の手順・困ったときの初動だけを抜き出しています。
変更のたびに、2 ページに収まっていることを確かめます。
