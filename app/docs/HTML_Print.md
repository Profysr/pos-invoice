Explored: 2 searches
No — the retail kit does not offer PDF output of receipts.
I searched the whole codebase: src/, docs/, apps/, and the CLI. The only "pdf" hits are in prose — docs/printer-matrix.md mentions PDF as a different printer category (PDF/IPP office printers), and docs/adr/0001-replace-escpos.md records a rejected alternative ("Print everything as PDF over IPP — works for office printers, not for drawer kick, partial cut").
What it does offer instead
Output	API	Notes
HTML	opsToHtml(ops, profile, options)	Paper-styled receipt, monospaced, honours size/style/alignment/font, inlines QR/barcodes/images as PNG. Also Printer.toHtml() for the recorded ops.
PNG	opsToPng(ops, profile, rasterizer?)	1-bit bitmap of how a bitmap-only printer would lay it out. Needs a canvas (@napi-rs/canvas, optional peer dep).
SVG	labelToSvg(label)	Label designs only, not receipts.
Printer bytes	encode(ops, profile) / toBuffer()	Raw ESC/POS / Star / ZPL / TSPL / EZPL for the printer itself.
The CLI mirrors this — retail-print-kit preview --out page.html or --out page.png; there is no --out page.pdf.
If you need a PDF
The cleanest path is to use the existing HTML preview as the source and convert it in the browser:
const { Printer, epsonTmT88 } = require('retail-print-kit');
const printer = new Printer(transport, epsonTmT88);
await printer.open();
printer.text('Thanks!');
const html = printer.toHtml();          // -> print this from a headless browser
Then use Puppeteer/Playwright (page.pdf({ format: 'A4' })) or a headless Chrome CLI to produce the PDF. Alternatively, opsToPng() gives you a bitmap you can embed in a PDF you assemble yourself.
Caveat worth knowing: the HTML preview is explicitly documented as "not byte-exact with any printer" — it's a visual approximation (it models columns, styles and alignment, but not the printer's exact glyph rendering). For a PDF that a customer expects to match the paper receipt, the PNG rasterizer output is actually the closer match, since it models the real dot grid.

Outcome in this app: the receipt exports (single receipt and ZIP) use `opsToPng()` in the Electron main process (`src/main/receipt-image.js`). It is not in the `retail-print-kit/browser` build, so the renderer sends the receipt and main renders the image.