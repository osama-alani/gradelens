# GradeLens

**AI-assisted exam cover-sheet grading, transliteration-aware fuzzy matching, Batch Audit Mode, and multi-format export (Excel, CSV, Google Sheets) — built with Bun, Hono, React, and TypeScript.**

GradeLens turns messy real-world grading workflows — printed attendance rosters, margin grades, stacks of handwritten exam cover pages, unlisted students, and missing group checkboxes — into a fast, auditable, human-in-the-loop pipeline.

---

## The Story Behind GradeLens

This project started after watching friends who work at universities as lecturers and teaching assistants spend hours manually copying and double-checking exam grades from stacks of paper cover sheets into spreadsheets. Doing this by hand across hundreds of students is exhausting and easy to get wrong — especially with handwritten names, inconsistent English transliterations, and papers mixed across different lab groups.

I decided to build a lightweight tool to automate the repetitive parts while keeping the instructor fully in control of verification. When we tested it on a real grading workflow, the accuracy and time savings were remarkable — turning hours of tedious manual entry and auditing into a few minutes of guided review.

**Why Google Gemini by default?** During testing, Google's Gemini vision models delivered outstanding accuracy on real-world handwritten exam sheets and printed rosters while remaining extremely affordable — and even free within generous API tier limits. GradeLens also supports OpenAI vision models (BYOK) so you can use whichever provider you prefer.

---

## Workflow Architecture

```mermaid
flowchart LR
  A["1. Roster Ingestion<br/>(Photos / Paste / CSV)"] --> B["2. Parallel Batch OCR<br/>(Gemini or OpenAI Vision)"]
  B --> C["3. Exception Review<br/>(Mark Mismatch, Unlisted, Missing Group)"]
  C --> D["4. Batch Audit Mode<br/>(Color-Coded & Photo-Ordered Rows)"]
  D --> E["5. Finalize & Export<br/>(Original Order -> .xlsx / .csv / Google Sheets)"]
```

### Key Features

1. **Multi-Input Roster Setup**
   - Upload photos of printed attendance/grade lists (`JPG`, `PNG`, `HEIC`) to extract names and pre-existing margin grades in exact printed order, **or** paste newline-separated names, **or** import CSV files.
2. **Fast Parallel Vision Extraction (BYOK — Bring Your Own Key)**
   - Users plug in their own **Google Gemini** (`gemini-3.5-flash-lite` / `gemini-3.5-pro`, or any custom model ID) or **OpenAI** (`gpt-4o-mini` / `gpt-4o`) API key directly in the UI (`localStorage`) or via `.env`.
   - Configurable bounded-concurrency worker pool (`1x–8x`, default `5x`) processes entire stacks of 20–35 cover photos in seconds.
   - Client-side **HEIC → JPEG** conversion and resizing keeps uploads fast.
3. **Dual-Check & Transliteration-Aware Fuzzy Matching**
   - Reads both the numeric **Mark** box and the handwritten **Written Mark** words, flagging any discrepancy before committing.
   - Normalizes common transliteration spelling variations (e.g., `Mohammed`/`Muhammed`, `Younis`/`Yunus`, `Taeb`/`Taib`, compound surname splits) and disambiguates students sharing the same first name.
   - Falls back across all groups when a student forgets to check their group box.
4. **Batch Audit Mode (Designed for Fast Human Verification)**
   - Every committed batch is placed **consecutively in exact photo order** and highlighted with its own pastel audit color (`Soft Yellow`, `Soft Green`, `Sky Blue`, `Warm Peach`, etc.).
   - Live counters show graded vs. remaining missing students per group, with a `Missing Only` filter and one-click `Undo Last`.
5. **One-Click Finalize & Multi-Format Export**
   - **Finalize** clears all audit highlight colors and restores every sheet to the **exact original printed roster order** (with newly added students placed cleanly at the bottom).
   - **Integrity Check** verifies zero duplicate names and validates all numeric grades (`0–100`).
   - Export to:
     - **Excel (`.xlsx`)**: Multi-sheet workbook (`Group A`, `Group B`, `Group C`, ...) with styled headers, frozen top row, centered grades, and optional batch colors.
     - **CSV**: Single group `.csv` or all groups bundled into a `.zip`.
     - **Google Sheets**: Creates a formatted multi-tab spreadsheet directly in your Google Drive via Google Sheets API v4 (using Google OAuth popup or pasted access token).

---

## Quick Start

### Prerequisites
- [Bun](https://bun.sh/) `>= 1.2`

### 1. Clone & Install

```bash
git clone https://github.com/osama-alani/gradelens.git
cd gradelens
bun install
```

### 2. Run in Development

```bash
bun run dev
```

- **Web UI:** http://localhost:5173
- **API Server:** http://localhost:3001

> **Try immediately without an API key:** GradeLens loads a sample demo dataset on first launch so you can explore Audit Mode, batch color tags, original-order restoration, integrity checks, and Excel/CSV exports right away.

### 3. Production Build & Start

```bash
bun run build
bun run start
```

The Hono server serves both `/api/*` and the compiled `client/dist` frontend on port `3001` (override with `PORT=8080`).

---

## Configuration (API Keys & Google Sheets)

### Vision AI Key (Required only for photo scanning)
Click **API Settings** in the top bar and enter either:
- A **Google Gemini API Key** (recommended: `gemini-3.5-flash-lite` for speed and handwriting accuracy, or set any custom model ID), or
- An **OpenAI API Key** (`gpt-4o-mini` or `gpt-4o`).

Keys entered in the UI are saved only in your browser's `localStorage` and forwarded to the local API server during extraction. Alternatively, copy `.env.example` to `.env` and set `GEMINI_API_KEY` or `OPENAI_API_KEY` server-side.

### Google Sheets Export Setup (Optional)
You can export directly to Google Sheets in two ways:
1. **1-Click OAuth Popup:** Create an OAuth 2.0 Web Client ID in Google Cloud Console (enable **Google Sheets API**, add `http://localhost:5173` and `http://localhost:3001` to Authorized JavaScript Origins), then paste the Client ID in **API Settings** (or set `VITE_GOOGLE_CLIENT_ID` in `.env`).
2. **Direct Access Token:** Paste a short-lived `https://www.googleapis.com/auth/spreadsheets` OAuth token directly inside the Export modal.

---

## Project Structure

```text
gradelens/
├── package.json              # Bun workspace root scripts (dev, build, start, test)
├── scripts/dev.ts            # Spawns Hono API + Vite dev server together
├── server/
│   └── src/
│       ├── index.ts          # Hono app + static asset serving in production
│       ├── pool.ts           # Bounded-concurrency worker pool
│       ├── matcher.ts        # Transliteration-aware fuzzy name matcher
│       ├── exporter.ts       # Excel (.xlsx) & CSV / ZIP generators
│       ├── providers/
│       │   └── vision.ts     # Unified Gemini & OpenAI Vision extractors
│       ├── routes/
│       │   ├── extract.ts    # POST /api/extract/roster & /api/extract/batch
│       │   └── export.ts     # POST /api/export/xlsx & /api/export/csv
│       └── __tests__/
│           └── core.test.ts  # Unit tests (bun test)
└── client/
    └── src/
        ├── components/       # Header, GradeTable, Modals (Settings, Roster, Batch, Export)
        ├── utils/            # Client-side HEIC/JPEG compression, ordering, Google Sheets API
        ├── constants/        # Pastel Audit Palette
        └── data/             # Fictional sample demo dataset
```

---

## Running Tests

```bash
bun test
```

## License

[MIT](LICENSE)
