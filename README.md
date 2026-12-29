# MultiTools v1.7

## Changes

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
   - **LibreOffice** (Word, Excel and PowerPoint to PDF)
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

## Settings

`PORT`, `HOST` (default `127.0.0.1`), `MAX_FILE_MB` (50), `MAX_TOTAL_MB` (200).
The browser also enforces 50 MB per file (`MAX` in `client/src/pages/Workspace.tsx`).

## Status

**Working**
- Compress, convert, resize, rotate/flip/grayscale and strip metadata for images, in batches, with ZIP download
- Images to PDF; compressed images to one PDF
- PDF compress, merge, split, rotate, reorder, delete, extract, protect, unlock, to JPG, to text
- Word, Excel, PowerPoint to PDF
- Word/character counter, case converter, duplicate line remover, whitespace cleaner
- Create and open ZIP files, QR code generator

**Not built yet** (shown greyed out in the app)
- PDF to Word, Excel, PowerPoint
- OCR, page numbers, watermark, crop, add images, metadata editor, annotate, form filling
- Image cropper, metadata viewer
- CSV, Excel and XML conversions and splitting
- Splitting large files, QR scanner, barcode generator and reader

**Known limits**
- BMP is uncompressed, so convert it to another format to shrink it.
- GIF compression usually saves very little.
- Lossless optimization covers PNG, WebP and AVIF, not JPG.
- PDF compression depends on content. Image-heavy scans shrink a lot, text-only files barely.
- Processing progress is real for uploads only. Server processing shows a spinner, not a made-up percentage.
- Downloads in Recent activity last until the page is reloaded.

## Before putting it online

Run it behind HTTPS. Ghostscript and LibreOffice parse untrusted files, so keep them updated and run the app in a container (see `Dockerfile`, not yet tested). Behind a proxy, configure Express `trust proxy` so rate limiting sees real addresses.
