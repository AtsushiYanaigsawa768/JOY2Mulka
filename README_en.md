<div align="center">

# JOY2Mulka

**Convert JapanO-Entry (JOY) Entry Lists to Mulka Startlist Format**

[![Python](https://img.shields.io/badge/Python-3.8+-blue.svg)](https://www.python.org/)
[![LuaLaTeX](https://img.shields.io/badge/LaTeX-LuaLaTeX-orange.svg)](https://www.luatex.org/)

**English** | [日本語](README.md)

</div>

---

**Guide (Japanese):** [How to use Mulka2 and run the computing centre](https://atsushiyanaigsawa768.github.io/JOY2Mulka/)

## Overview

JOY2Mulka is a tool designed to streamline orienteering competition management. It reads entry lists from JapanO-Entry (JOY) and automatically generates Mulka-compatible startlists. It is for individual events and training events. It cannot make relay data.

---

## Features

| Feature | Description |
|---------|-------------|
| **Multi-lane Support** | Configure start times, classes, and intervals per lane |
| **Class Splitting** | Auto-split classes (e.g., M21A → M21A1, M21A2) |
| **Ranking Distribution** | Fair group distribution using JOA rankings. The desktop app fetches them from the site. If that fails, or in the browser version, load a table with the headings `順位` (rank) and `氏名` (name) as `.csv` or `.xlsx` |
| **Affiliation Separation** | Prevent consecutive same-club runners. Runners whose club is `無所属` (no club) are not treated as one club. The start order is always drawn by lot (except in practice mode) |
| **Early / Late** | Places a runner or a whole club in the first 20 % (early) or the last 20 % (late) of the class |
| **Near** | Places chosen runners at close start times, never directly after each other, with a set number of minutes between them (less in small classes) |
| **Bib Numbers** | First number of the lane plus the position in the lane; a lane with 100 or more runners gets 5 digits |
| **Role Start Lists** | Seven lists for first aid, start and finish, each in its own order, as `.csv` and `.tex` (six in practice mode) |
| **Draw Record** | Keeps the app version, the random seed and the settings in `Draw_Record.txt`, and the ranks used for classes split by ranking, with whether they were fetched or read from a file. It can contain names of runners who asked for an early, late or near start, so do not publish it |
| **Bilingual LaTeX** | Switch between English and Japanese |
| **Furigana Support** | Name readings for announcements |

---

## Quick Start

New to running the timing and results desk? Start with the web guide (in Japanese).

| What | Where |
|---------|-------------|
| Web guide | [`docs/index.html`](docs/index.html) (open it in a browser) |
| App manual | [`docs/manual/JOY2Mulka_Manual.pdf`](docs/manual/JOY2Mulka_Manual.pdf) |
| Textbook | [`docs/textbook/`](docs/textbook/) |
| Sample files | [`sample/`](sample/README.md) |

### Get the app (Windows)

1. Open the [latest release](https://github.com/AtsushiYanaigsawa768/JOY2Mulka/releases/latest).
2. Under **Assets**, click `JOY2Mulka-Portable.exe` to download it.
3. Double-click the downloaded file. No installation is needed.
4. Windows may show a SmartScreen warning because the file is not signed. Click **More info**, then **Run anyway**, only if you downloaded the file from the page above.

Use version 3.0.0 or later. Earlier versions have a bug: in some cases they do not draw the start order by lot.

### Run from source or build it yourself

Use this on a Mac, or if you want to build the file yourself (Node.js required):

```bash
cd joy2mulka-web
npm install
npm run electron:dev    # start the app
npm run electron:dist   # build JOY2Mulka-Portable.exe in joy2mulka-web/release
```

---

## Command-line version (old)

This version predates the app and is driven by a JSON configuration file. Use the app unless you need the command line. Everything below describes the command-line version.

### 1. Install

```bash
pip install pandas lxml
```

### 2. Run

```bash
python joy2mulka.py <entry_list.csv> <config.json>
```

### Try with Sample Data

You can quickly test the tool using the included sample data:

```bash
# Run with sample data
python joy2mulka.py sample/sample_entrylist.csv sample/config.json

# Specify output directory
python joy2mulka.py sample/sample_entrylist.csv sample/config.json --output-dir output

# Skip ranking lookup (for offline use)
python joy2mulka.py sample/sample_entrylist.csv sample/config.json --no-ranking
```

### 3. Check Output

The following files are generated in the output folder:

```
output_folder/
├── Startlist.csv          # For Mulka import
├── Role_Startlist.csv     # Staff use (with check-in column)
├── Public_Startlist.tex   # Public display LaTeX
├── Role_Startlist.tex     # Staff LaTeX (with furigana)
└── Class_Summary.csv      # Entry counts per class
```

---

## Command Line Options

| Option | Description | Default |
|--------|-------------|---------|
| `--no-ranking` | Skip ranking lookup | - |
| `--output-dir <path>` | Output directory | Current |
| `--seed <number>` | Random seed for reproducibility | - |

**Example:**

```bash
python joy2mulka.py sample/sample_entrylist.csv sample/config.json --output-dir output
```

---

## Configuration File

### Basic Structure

```json
{
    "output_folder": "Competition2024",
    "competition_name": "Sample Competition",
    "language": "en",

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

Three rules:

- In `splits`, write a class name that is in the entry list (e.g. `M21A`). A name that is not there is not split, and a warning is printed.
- In `classes` of a lane, write the names after splitting (e.g. `M21A1`, `M21A2`). Write each class only once. Runners whose class is in no lane are left out of the start list.
- Choose each `start_number` so that the numbers of the lanes do not overlap. If they do, the program stops without writing any file.

### Configuration Options

<details>
<summary><b>Global Settings</b></summary>

| Key | Description | Example |
|-----|-------------|---------|
| `output_folder` | Output folder name; also the title on page 1 of the `.tex` files | `"Competition2024"` |
| `competition_name` | Competition name, printed at the top of each page of the `.tex` files | `"My Competition"` |
| `language` | Language setting | `"en"` or `"ja"` |

</details>

<details>
<summary><b>Lane Settings</b></summary>

| Key | Description | Example |
|-----|-------------|---------|
| `start_time` | First start time | `"11:00"` |
| `classes` | List of classes | `["M21A1", "M20A"]` |
| `start_number` | Bib number of the first runner | `1100` |
| `interval` | Minutes between starts | `2` |
| `affiliation_split` | Prevent same-club consecutive | `true` |

</details>

<details>
<summary><b>Per-class Overrides (<code>class_overrides</code>, optional)</b></summary>

Keyed by class name; overrides the lane's `start_time`, `start_number`, `interval` and `affiliation_split`.

```json
"class_overrides": {
    "M21AS": { "start_time": "10:30", "interval": 3 }
}
```

A class with its own `start_time` starts then and does not advance the lane's clock (likewise `start_number` and the lane's numbering).
For split classes, use the name after splitting (e.g. `M21A1`).

</details>

<details>
<summary><b>Split Settings</b></summary>

| Key | Description | Example |
|-----|-------------|---------|
| key in `splits` | Name of the class to split | `"M21A"` |
| `count` | Number of groups | `2` |
| `suffix_format` | Text added to the class name; `{}` becomes 1, 2, … | `"{}"` → M21A1, M21A2 |
| `use_ranking` | Use JOA rankings | `true` |

</details>

---

## LaTeX Output

### Requirements

Generated `.tex` files require **LuaLaTeX** for compilation.

### Using Overleaf

1. Upload the `.tex` file
2. **Menu** → **Settings** → Change **Compiler** to **LuaLaTeX**
3. Click **Recompile**

### Local Compilation

```bash
lualatex Public_Startlist.tex
lualatex Role_Startlist.tex
```

### Required Packages

- `ltjsarticle` - Japanese document class for LuaLaTeX
- `luatexja-ruby` - For furigana display
- `geometry`, `longtable`, `booktabs`, `fancyhdr`

---

## Algorithms

### Class Splitting

```
Ranked runners:
  Rank 1 → Group 1
  Rank 2 → Group 2
  Rank 3 → Group 1
  ... (distributed by modulo)

Unranked runners:
  Randomly distributed to balance group sizes
```

### Affiliation Separation

1. Shuffle the runners of each class randomly
2. Greedy algorithm to avoid consecutive same-club
3. "/" and "," separators treated as multiple affiliations
4. Trailing numbers ignored (ClubA1 = ClubA)
5. Runners whose club is `無所属` (no club) are not treated as one club, so they can follow each other

---

## File Structure

```
JOY2Mulka/
├── docs/                  # Web guide, app manual, textbook
├── joy2mulka-web/         # The app (browser and desktop)
├── joy2mulka.py           # Command-line main program
├── entry_parser.py        # Entry list parser
├── ranking_fetcher.py     # JOA ranking lookup
├── startlist_generator.py # Startlist generation
├── output_formatter.py    # Output formatters
├── README.md              # Japanese documentation
├── README_en.md           # This file (English)
└── sample/
    ├── config.json        # Sample configuration
    └── sample_entrylist.csv
```

---

## Notes

- Mixed full-width/half-width spaces in names are auto-normalized
- A row whose class is "〃" gets the class of the row above; the row numbers are printed
- A card number without any digit (such as "レンタル" or "-") means the runner needs a rental card
- Full-width digits, a leading "SI" or "E", and separators ("8,109,371", "810 9371") in card numbers are corrected. Card numbers that cannot be read are listed with row and name; check them with the runner and correct the entry list
- Supports UTF-8 (with BOM), Shift-JIS, and EUC-JP encodings
- Both tab-separated and comma-separated CSV files supported

---

<div align="center">

**Made for Orienteering Competition Management**

</div>
