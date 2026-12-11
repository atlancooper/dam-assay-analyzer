# DAM Assay Analyzer

A zero-install, privacy-first browser workstation for analyzing **TriKinetics Drosophila Activity Monitor (DAM)** sleep and locomotor activity data.

**Live Web App (GitHub Pages):** https://atlancooper.github.io/dam-assay-analyzer/

> **100% Client-Side & Privacy-Safe**: All `Monitor*.txt` files are parsed and analyzed strictly in your local browser memory. No experimental data is ever uploaded to any server.

## Features

- **Multi-File Group Comparison (`1 File = 1 Group`)**: Drag and drop multiple `Monitor*.txt` files (e.g., Control, Drug A, Drug B), rename each file inline as its experimental group, customize colors, or assign identical names to pool multiple monitors into one group (e.g., `n = 64`). Also supports splitting channels within a single monitor (`ch1–ch32`).
- **Automatic Photoperiod Detection & Flexible Slicing**: Auto-detects Lights ON (`0→1`, ZT0) and Lights OFF (`1→0`, ZT12) transitions from the Light column, with Single-Day LD, Multi-Day Average, Per-File Day Override, and Manual ZT0 Slicing modes.
- **Comprehensive Drosophila Sleep & Locomotor Metrics**:
  - Standard `≥5 min` immobility sleep scoring (customizable threshold)
  - Total / Day / Night Sleep, 1st Sleep Latency, Night Sleep Latency
  - Total / Day / Night Sleep Bout Count, Mean & Max Bout Duration
  - 1st 1h Sleep, 1st 3h Sleep, Custom ZT Window Sleep & Activity
  - Total / Day / Night Locomotor Activity & Waking Activity (counts / waking min)
  - Automatic Dead / Empty Channel Detection & Visual Sleepogram / Actogram QC
- **Publication-Ready Charts & Built-in Statistics**:
  - 30-min (or 15/60-min) Sleep & Locomotor Mean ± SEM profiles with LD photoperiod bar
  - Grouped Bar / Box + Individual Fly Scatter plots with automatic significance brackets (`*`, `**`, `***`, `****`, `ns`)
  - Built-in Welch's t-test, Student's t-test, Mann-Whitney U, One-way ANOVA (Holm-Bonferroni post-hoc), and Kruskal-Wallis (Dunn's post-hoc)
  - 1-click **Vector SVG** and **300 DPI PNG** export
- **Clean Excel & GraphPad Prism Export**:
  - Multi-sheet `.xlsx` analysis workbook (`Summary_Stats`, `Fly_Parameters`, `30min_Sleep`, `30min_Locomotor`, and trimmed `Raw_*` 1-min slices)
  - GraphPad Prism-ready `.xlsx` and 1-click clipboard copy (Column tables for parameters, XY replicate tables for 30-min profiles)
- **Bilingual UI (`EN | 中文`)**: Defaults to English on open; instant switch to Chinese in the top bar without losing loaded data.

## Usage

### Option 1: Use Online (GitHub Pages)
Open the hosted GitHub Pages link directly in Chrome, Edge, Safari, or Firefox, then drag and drop your `Monitor*.txt` files.

### Option 2: Run Offline (Single File)
Download [`DAM_Analyzer.html`](./DAM_Analyzer.html) and double-click it to open offline in any modern browser.

## Development

Source files live in `src/`:
- `src/i18n.js` — Bilingual EN/ZH dictionary
- `src/dam-engine.js` — TriKinetics DAM parser, LD cycle detector, sleep & locomotor engine
- `src/stats.js` — Pure-JS parametric & non-parametric statistical tests
- `src/charts.js` — Pure-SVG publication plotting engine + 300 DPI PNG export
- `src/exporters.js` — Pure-JS offline OpenXML `.xlsx` & GraphPad Prism exporter
- `src/app.js`, `src/styles.css`, `src/template.html` — UI and state controller

Rebuild standalone `DAM_Analyzer.html` and `index.html` after editing `src/`:
```bash
python build.py
```
