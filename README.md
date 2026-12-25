<div align="center">

# JOY2Mulka

**JapanO-Entry（JOY）エントリーリスト → Mulka スタートリスト変換ツール**

[![Python](https://img.shields.io/badge/Python-3.8+-blue.svg)](https://www.python.org/)
[![LuaLaTeX](https://img.shields.io/badge/LaTeX-LuaLaTeX-orange.svg)](https://www.luatex.org/)

[English](README_en.md) | **日本語**

</div>

---

**大会での使い方：** [Mulka2 の使い方と計算センターの手引き](https://atsushiyanaigsawa768.github.io/JOY2Mulka/)

## 概要

JOY2Mulka は、オリエンテーリング大会の計算センター（計セン）が使うツールです。
JapanO-Entry（JOY）のエントリーリストを読み込み、Mulka2 に取り込むスタートリストを作ります。
役職用と公開用のスタートリストも、同じデータから作ります。
個人戦と練習会で使います。リレーのデータは作れません（[リレーの手順](docs/site/relay.html)）。

---

## 機能一覧

| 機能 | 説明 |
|------|------|
| **複数レーン対応** | レーンごとにスタート時刻、クラス、スタート間隔を設定します |
| **クラス分割** | M21A を M21A1 と M21A2 に分けるように、人数の多いクラスを分けます |
| **ランキング配分** | JOA ランキングを使い、各組の実力をそろえます。デスクトップ版はサイトから取得します。取得できないときとブラウザ版では、「順位」と「氏名」の列がある表（`.csv` / `.xlsx`）を読み込みます |
| **同一所属回避** | 同じ所属の人が続けてスタートしないように並べます。「無所属」の人どうしは、同じ所属とは数えません。出走順は抽選で決まります（練習会モードを除く） |
| **早め・遅め** | 早めはクラスの先頭 20 %、遅めは最後の 20 % に置きます。個人でも所属ごとでも指定できます |
| **近め** | 指定した複数人を、近い時刻に出走させます。続けては出さず、指定した分数を空けます（クラスの人数が少ないと短くなります）。早め・遅めと重ねて指定できます |
| **ゼッケン番号** | レーンごとの開始番号に、レーン内の順番を足した番号です。1 つのレーンが 100 人以上なら、そのレーンは 5 桁になります |
| **役職別スタートリスト** | 救護、スタート、フィニッシュ用を、並び順を変えて 7 種類（練習会モードは 6 種類）、`.csv` と `.tex` で出力します |
| **抽選の記録** | アプリの版、乱数シード、設定を `Draw_Record.txt` に残します。ランキング順に分けたクラスは、使った順位と、サイトから取得したかファイルから読み込んだかも残します。早め・遅め・近めを頼んだ人の氏名が入ることがあるので、公開しないでください |
| **多言語LaTeX** | 英語と日本語を切り替えられます |
| **ふりがな対応** | 役員用リストに読み仮名を付けます |

---

## クイックスタート

計センを初めて担当する人は、先に手引きを読んでください。大会の種類とカードの種類を選ぶと、必要な手順だけが出ます。

| 使うもの | 場所 |
|------|------|
| Web の手引き | [`docs/index.html`](docs/index.html)（ブラウザで開きます） |
| アプリの使い方 | [`docs/manual/JOY2Mulka_Manual.pdf`](docs/manual/JOY2Mulka_Manual.pdf) |
| 計セン運営のテキストブック | [`docs/textbook/`](docs/textbook/)（本編104ページ／練習会版21ページ／最小手順シート1枚） |
| 入出力ファイルのサンプル | [`sample/`](sample/README.md) |

### アプリを入手する（Windows）

1. [ダウンロードのページ](https://github.com/AtsushiYanaigsawa768/JOY2Mulka/releases/latest)を開きます。
2. 「Assets」の下にある `JOY2Mulka-Portable.exe` を押して、ダウンロードします。
3. ダウンロードしたファイルをダブルクリックします。インストールは要りません。
4. 「Windows によって PC が保護されました」と出ることがあります。ファイルに署名が無いためです。上のページからダウンロードしたファイルのときだけ、【詳細情報】→【実行】の順に押します。

3.0.0 以降を使ってください。それより前の版には、抽選が行われないことがある不具合があります。

### ソースから起動する、自分で作る

Mac で使うときと、自分で作るときの方法です（Node.js が必要です）。

```bash
cd joy2mulka-web
npm install
npm run electron:dev    # アプリを起動します
npm run electron:dist   # joy2mulka-web/release に JOY2Mulka-Portable.exe を作ります
```

---

## コマンドライン版（旧）

アプリができる前の版です。画面を使わず、設定ファイル（JSON）を書いて動かします。
ふだんはアプリを使ってください。ここから下は、コマンドライン版の説明です。

### 1. インストール

```bash
pip install pandas lxml
```

### 2. 実行

```bash
python joy2mulka.py <エントリーリスト.csv> <設定.json>
```

### サンプルデータで試す

同梱のサンプルデータで動作を確かめられます。

```bash
# サンプルデータで実行
python joy2mulka.py sample/sample_entrylist.csv sample/config.json

# 出力先を指定する場合
python joy2mulka.py sample/sample_entrylist.csv sample/config.json --output-dir output

# ランキング取得をスキップする場合（オフライン環境向け）
python joy2mulka.py sample/sample_entrylist.csv sample/config.json --no-ranking
```

### 3. 出力ファイル確認

指定した出力フォルダに、次のファイルができます。

```
出力フォルダ/
├── Startlist.csv          # Mulkaインポート用
├── Role_Startlist.csv     # スタッフ用（チェックイン欄付き）
├── Public_Startlist.tex   # 公開用LaTeX
├── Role_Startlist.tex     # 役員用LaTeX（ふりがな付き）
└── Class_Summary.csv      # クラス別人数
```

---

## コマンドラインオプション

| オプション | 説明 | デフォルト |
|-----------|------|-----------|
| `--no-ranking` | ランキングを取得しません | - |
| `--output-dir <パス>` | 出力先のフォルダを指定します | カレント |
| `--seed <数値>` | 乱数シードを指定します（同じ結果を再現するため） | - |

**実行例：**

```bash
python joy2mulka.py sample/sample_entrylist.csv sample/config.json --output-dir output
```

---

## 設定ファイル

### 基本構造

```json
{
    "output_folder": "Competition2024",
    "competition_name": "サンプル大会",
    "language": "ja",

    "lanes": {
        "Lane 1": {
            "start_time": "11:00",
            "classes": ["M21A1", "M20A"],
            "start_number": 1100,
            "interval": 2,
            "affiliation_split": true
        },
        "Lane 2": {
            "start_time": "11:01",
            "classes": ["M21A2"],
            "start_number": 1200,
            "interval": 2,
            "affiliation_split": true
        }
    },

    "splits": {
        "M21A": {
            "count": 2,
            "suffix_format": "{}",
            "use_ranking": true
        }
    }
}
```

次の 3 つを守ってください。

- `splits` には、エントリーリストにあるクラス名（例: `M21A`）を書きます。無い名前だと、分割されず、警告が出ます。
- `lanes` の `classes` には、分割後の名前（例: `M21A1`、`M21A2`）を書きます。同じクラスは 1 回だけ書きます。どのレーンにも無いクラスの人は、スタートリストに入りません。
- `start_number` は、レーンどうしで番号が重ならないように決めます。重なると、ファイルを作らずに止まります。

### 設定項目

<details>
<summary><b>グローバル設定</b></summary>

| 項目 | 説明 | 例 |
|------|------|-----|
| `output_folder` | 出力フォルダ名。`.tex` の 1 ページ目の表題にもなります | `"Competition2024"` |
| `competition_name` | 大会名。`.tex` の各ページの上に入ります | `"第30回大会"` |
| `language` | 言語設定 | `"ja"` または `"en"` |

</details>

<details>
<summary><b>レーン設定</b></summary>

| 項目 | 説明 | 例 |
|------|------|-----|
| `start_time` | 開始時刻 | `"11:00"` |
| `classes` | クラス一覧 | `["M21A1", "M20A"]` |
| `start_number` | 最初の人のゼッケン番号 | `1100` |
| `interval` | スタート間隔（分） | `2` |
| `affiliation_split` | 所属分離 | `true` |

</details>

<details>
<summary><b>クラス別の上書き設定（<code>class_overrides</code>・任意）</b></summary>

クラス名をキーにして、レーン設定の `start_time`・`start_number`・`interval`・`affiliation_split` を上書きします。

```json
"class_overrides": {
    "M21AS": { "start_time": "10:30", "interval": 3 }
}
```

`start_time` を指定したクラスはその時刻から始まり、レーンの時刻は進みません（`start_number` と連番も同様）。
分割するクラスは、分割後の名前（例: `M21A1`）で指定します。

</details>

<details>
<summary><b>クラス分割設定</b></summary>

| 項目 | 説明 | 例 |
|------|------|-----|
| `splits` のキー | 分けるクラスの名前 | `"M21A"` |
| `count` | 分割数 | `2` |
| `suffix_format` | クラス名の後ろに付ける文字。`{}` に 1、2…が入ります | `"{}"` → M21A1、M21A2 |
| `use_ranking` | ランキング使用 | `true` |

</details>

---

## LaTeX出力について

### 必要条件

生成される `.tex` ファイルは **LuaLaTeX** でのコンパイルが必要です。

### Overleafでの使用方法

1. `.tex` ファイルをアップロードします。
2. **Menu** → **Settings** → **Compiler** を **LuaLaTeX** に変えます。
3. **Recompile** を押します。

### ローカル環境

```bash
lualatex Public_Startlist.tex
lualatex Role_Startlist.tex
```

### 必要パッケージ

- `ltjsarticle` - 日本語ドキュメントクラス
- `luatexja-ruby` - ふりがな表示
- `geometry`, `longtable`, `booktabs`, `fancyhdr`

---

## アルゴリズム

### クラス分割

```
ランキングあり選手:
  1位 → グループ1
  2位 → グループ2
  3位 → グループ1
  ...（順番に配ります）

ランキングなし選手:
  各組の人数がそろうように、ランダムに配ります
```

### 所属分離

1. クラスごとに、選手の順番をランダムに並べ替えます。
2. 先頭から、直前の人と所属が重ならない人を選んで並べます。
3. 「/」「,」で区切った所属は、複数の所属として扱います。
4. 末尾の数字は無視します（ClubA1 と ClubA は同じ所属です）。
5. 「無所属」の人どうしは、同じ所属とは数えません。続けて並ぶことがあります。

---

## ファイル構成

```
JOY2Mulka/
├── docs/                  # Web の手引き、アプリのマニュアル、テキストブック
├── joy2mulka-web/         # アプリ（ブラウザ版・デスクトップ版）
├── joy2mulka.py           # コマンドライン版のメインプログラム
├── entry_parser.py        # エントリーリストパーサー
├── ranking_fetcher.py     # JOAランキング取得
├── startlist_generator.py # スタートリスト生成
├── output_formatter.py    # 出力フォーマッター
├── README.md              # このファイル（日本語）
├── README_en.md           # 英語版ドキュメント
└── sample/
    ├── config.json        # サンプル設定
    └── sample_entrylist.csv
```

---

## 注意事項

- 氏名の中の全角と半角のスペースは、自動でそろえます。
- クラスが「〃」の行は、上の行と同じクラスにします。その行の番号が画面に出ます。
- カード番号の欄に数字が無い人（「レンタル」「-」など）は、カードを貸す人として扱います。
- 全角の数字、頭の「SI」と「E」、「8,109,371」や「810 9371」の区切りは、自動で直します。番号として読めない欄は、行の番号と氏名を画面に出します。本人に番号を確かめて、エントリーリストを直してください。
- UTF-8（BOM 付き）、Shift-JIS、EUC-JP のファイルを読み込めます。
- タブ区切りとカンマ区切りの両方を読み込めます。

---

<div align="center">

**Made for Orienteering Competition Management**

</div>
