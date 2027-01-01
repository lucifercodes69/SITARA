# SITARA v2.5

**An all-in-one platform for file, document and image tools.**

Website: https://sitara-tools.netlify.app

## Features

- **Image Tools:** Compress, convert, resize, crop, rotate, flip, grayscale and remove metadata.
- **PDF Tools:** Compress, merge, split, organize, protect, unlock, annotate, watermark, crop, add images, manage metadata and fill forms.
- **Document Conversion:** PDF to JPG, text, Word, Excel and PowerPoint. Images, Word, Excel, PowerPoint and CSV to PDF.
- **Data Tools:** CSV, Excel, JSON and XML conversions. Split CSV and Excel files.
- **Archive Tools:** Create and open ZIP files and split large files.
- **QR & Barcode Tools:** Generate and read QR codes and barcodes.
- **Text Utilities:** Common text-processing tools.

## Technology Stack

- Frontend: React, TypeScript and Vite.
- Backend: Node.js, Express and TypeScript.
- Hosting: Netlify and Render.
- Desktop: Windows application with offline processing.

## Version History

- **v2.5:** Updated website and Windows application logos and icons with transparent backgrounds.
- **v2.4:** Renamed the Windows application to SITARA, reduced its size and introduced a customizable installer.
- **v2.3:** Rebranded the website as SITARA and introduced the new logo.
- **v2.2:** Introduced the Silver and Black website theme.
- **v2.1:** Added browser-based app installation support (PWA).
- **v2.0:** Introduced the Windows desktop application with offline processing.
- **v1.8–v1.9:** Expanded PDF, OCR, document conversion, data, QR, barcode and annotation tools.

## Local Setup

### Requirements

- Node.js 22.12 or newer.
- npm.
- Ghostscript (PDF compression and rendering).
- qpdf (PDF structural operations).
- LibreOffice (Office document conversions).
- Tesseract OCR (English and Hindi OCR).

Image tools do not require these external programs.

Ensure the required programs are installed and accessible through PATH.

On Windows, custom executable paths can also be configured using:

- `GS_PATH`
- `QPDF_PATH`
- `SOFFICE_PATH`

### Installation

```bash
npm install
npm run build
npm start

## License and branding

The source code is licensed under the [GNU AGPL-3.0](LICENSE).

The **SITARA** name and logo belong to Ashish Mishra and are **not** covered by that license. Do not use them for your own or a modified version without written permission. Third-party components keep their own licenses.
