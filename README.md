# SITARA v2.5

Website: https://sitara-tools.netlify.app

## Changes

- **v2.5**: website and Windows app logo and icons without a background.
- **v2.4**: Windows app renamed to SITARA, smaller, with a new dark installer where you choose the parts.
- **v2.3**: the website is now called SITARA, with its new logo.
- **v2.2**: Silver and Black theme for the website.
- **v2.1**: the website can be installed as an app from the browser address bar.
- **v2.0**: Windows desktop app with all engines included; works offline.
- **v1.9**: Annotate PDF (highlight, text, draw, box, line, arrow).
- **v1.8**: 24 more tools (PDF editing, OCR, PDF to Office, CSV/Excel/JSON/XML, cropper, metadata, QR and barcode readers, file splitter).
- **v1.7**: pages change with a smooth fade instead of sliding.
- **v1.6**: website can be hosted on Netlify while the Render server does the processing (`netlify.toml`, `ALLOWED_ORIGIN`).
- **v1.5**: pages slide up or down following sidebar order; lighter effects for smoother motion.
- **v1.4**: pages swipe left or right following sidebar order; smoother theme, sidebar and magnetic motion.
- **v1.3**: round glass sun/moon theme button, animated page transitions, magnetic effect on most elements.
- **v1.2**: tool cards are magnetic; removed the word wobble.
- **v1.1**: magnetic buttons, circular dark mode wipe, words wobble on hover.
- **v1.0**: first version.

File and document tools: React + TypeScript + Vite front end, Express back end.

## Run it

1. Install Node.js 22.12 or newer.
2. Install these programs and make sure they are on your PATH:
   - **Ghostscript** (PDF compress, PDF to JPG, PDF to text)
   - **qpdf** (all PDF tools)
   - **LibreOffice** (Office and CSV to PDF, PDF to Word and PowerPoint)
   - **Tesseract** with the English and Hindi language data (OCR PDF only; set it on PATH)
   On Windows, add each program's `bin` or `program` folder to PATH, or set `GS_PATH`, `QPDF_PATH`, `SOFFICE_PATH`.
   Image tools work without any of them.
3. In this folder:

```
npm install
npm run build
npm start
```

Open http://localhost:3001.

For development, run `npm run dev:server` and `npm run dev:client` in two terminals.

## Windows desktop app

The installer is built by GitHub Actions (`.github/workflows/desktop.yml`) with Inno Setup (`desktop/installer`) and published under Releases. It runs the same server inside the app, bundles Ghostscript, qpdf, Tesseract and LibreOffice (each optional except qpdf), and needs no internet. Ghostscript is AGPL licensed: check its terms before giving the installer to other people.

## Settings

`PORT`, `HOST` (default `127.0.0.1`), `MAX_FILE_MB` (50), `MAX_TOTAL_MB` (200).
The browser also enforces 50 MB per file (`MAX` in `client/src/pages/Workspace.tsx`).

## Status

**Working**
- Images: compress, convert, resize, crop, rotate/flip/grayscale, view and remove metadata
- PDF: compress, merge, split, organize, protect, unlock, annotate, page numbers, watermark, crop, add images, metadata, form filling, OCR (English and Hindi)
- Conversions: PDF to JPG, text, Word, Excel, PowerPoint; images, Word, Excel, PowerPoint and CSV to PDF
- Data: CSV, Excel, JSON and XML conversions; split CSV and Excel
- ZIP create and open, split large files, QR and barcode generate and read, text utilities

**Known limits**
- BMP is uncompressed, so convert it to another format to shrink it.
- GIF compression usually saves very little.
- Lossless optimization covers PNG, WebP and AVIF, not JPG.
- PDF compression depends on content. Image-heavy scans shrink a lot, text-only files barely.
- PDF to Word, Excel and PowerPoint are approximate. Excel output suits simple tables.
- OCR is limited to 20 pages (`OCR_MAX_PAGES`). Text added to PDFs (watermark, form fields) supports Latin characters only.
- Processing progress is real for uploads only. Server processing shows a spinner, not a made-up percentage.
- Downloads in Recent activity last until the page is reloaded.

## Before putting it online

Run it behind HTTPS. Ghostscript and LibreOffice parse untrusted files, so keep them updated and run the app in a container (see `Dockerfile`, not yet tested). Behind a proxy, configure Express `trust proxy` so rate limiting sees real addresses.
