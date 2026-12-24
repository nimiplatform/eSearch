# eSearch

eSearch is a local-first screenshot capture, canvas annotation, OCR, and AI translation workbench adapted from [xushengfeng/eSearch](https://github.com/xushengfeng/eSearch).

## What you can do today

1. **Load or capture an image** — Capture a screen or window with Screen Capture, paste directly from your clipboard (`Ctrl+V`), upload/drop an image file, or open the built-in sample capture.
2. **Annotate & export locally** — Draw freehand strokes, arrows, rectangles, ellipses, text labels, numbered steps, or mosaic privacy blocks over your image, rotate/flip or add framing padding, and export as PNG, JPEG, or WebP without signing in.
3. **Edit text & clippings locally** — Type, edit, search/replace (with regular expressions), undo/redo, and save local clippings directly in your browser or Nimi Desktop window.
4. **Extract text with Nimi Document OCR** — Run optional high-accuracy OCR (`ocr` slot) on the loaded image to populate the editor and highlight recognized word boxes on the canvas.
5. **Translate, clean OCR, explain & summarize with Nimi AI** — Stream translations (with back-translation check), OCR cleanup, code/UI explanations (with optional image attachment), summaries, or custom questions through your configured Nimi `translator` model, with instant cancel support.

## Setup & sign-in

- **No sign-in required for local capture, annotation, text editing, or export.** The workbench opens immediately ready to use.
- **Sign-in & model selection on demand.** The first time you run **OCR** or an **AI Translate / Assist** action while disconnected or before selecting a model, Nimi Center opens so you can connect your PC and assign models for the `translator` (required for AI text/translation) and `ocr` (optional for Document OCR) slots.

## Data handling & storage

- Images, canvas annotations, editor drafts, and saved clippings stay locally on your device (`localStorage` for clippings and workspace preferences; downloaded files go where you save them).
- When you trigger **OCR** or an **AI Translate / Assist** action, only the text (and the current image when running OCR or when **Include Image** is checked) is sent through Nimi Runtime to the model configured in your Nimi account.

## Known limits

- Global OS hotkeys, system tray pinning, and background screen video recording from the original desktop-only Electron shell are not active in the managed-web/web workbench. If Screen Capture (`getDisplayMedia`) is denied or unavailable in your current browser or Desktop host (until `setDisplayMediaRequestHandler` is enabled by the host), use **Open Image**, **Paste (`Ctrl+V`)**, drag-and-drop, or **Sample** instead.
- High-accuracy **Document OCR** requires a model assigned to the optional `ocr` (`document.ocr`) slot in Nimi Center.

## Help & source

- Repository: https://github.com/nimiplatform/eSearch
- Issues & feedback: [Nimi Issues](https://github.com/nimiplatform/nimi/issues)
- Upstream project (GPL-3.0): https://github.com/xushengfeng/eSearch
