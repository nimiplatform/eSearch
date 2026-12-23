# Release Notes — eSearch 15.8.0

- Delivered eSearch (`xushengfeng/eSearch`, GPL-3.0) for Nimi Managed Web and Hosted Web carriers with immediate local-first screenshot capture, clipboard/file image loading, Fabric.js canvas annotation (freehand, arrow, shapes, text, numbered steps, mosaic, framing, rotation), lossless PNG/JPEG/WebP export, text editor with regex find/replace, and local clippings history.
- Adopted Nimi App Shell 0.28.0, SDK 0.27.1, and App Tools 0.18.1 with canonical session snapshot lifecycle (`snapshot.revoked` / `snapshot.view`), streaming AI translation/cleanup/explanation (`translator` slot) with stream-truncation protection, and on-demand Document OCR (`ocr` slot via Nimi Runtime `document.ocr`, with word-box overlay and click-to-copy).
- Aligned Hosted Web release packaging so all executable assets emit under `_releases/<version>/` with zero bundle verification violations.
