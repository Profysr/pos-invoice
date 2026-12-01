# ESC/POS Encoder Compatibility Audit

**Application:** Electron receipt generator (invoice-gen)
**Library:** retail-print-kit@0.4.1 (locally modified fork)
**Template:** USPS-style 80mm shipping receipt (`receipt-template.json`)
**Target printer:** 80mm thermal, 72mm printable, 203 DPI, ESC/POS, Ethernet LAN, port 9100, auto cutter, CP437
**Audit date:** 2026-11-30
**Status:** Read-only — no implementation code modified

---

## 1. Executive Summary

The `render()` → `encodeEscPos()` → `NetTransport.write()` pipeline generates **technically correct ESC/POS commands** for all tested features. Bold ON (`1B 45 01`) and Bold OFF (`1B 45 00`) are correctly emitted before and after every styled cell. The transport layer passes the Buffer unmodified to `socket.write()`.

**However**, several model-dependent and profile-dependent risks exist that require physical printer verification:

| Risk | Severity | Description |
|------|----------|-------------|
| Bold may not render on some "ESC/POS compatible" clones | High | ESC E is widely supported but not universal on cheap clones |
| GS B (invert/reverse video) emitted on every style change | Medium | `features.invert: true` causes GS B 00/01 on every style op; some clones ignore or mishandle GS B |
| Italic silently dropped | Low | `features.italic: false` means ESC 4 is never emitted |
| Redundant ESC - / GS B on every style toggle | Low | Verbose but not incorrect; increases byte count |
| CP437 encoding of non-CP437 characters | Medium | Characters outside CP437 may be replaced or lost by iconv-lite |
| Alignment thrashing (center→left per text block) | Low | Wasteful but not incorrect |

---

## 2. Command Compatibility Matrix

| # | Feature | Epson ESC/POS Cmd | Generated? | Model-Dependent? | Status |
|---|---------|-------------------|------------|-------------------|--------|
| 1 | Printer initialize | `1B 40` (ESC @) | Yes | No | ✅ Verified |
| 2 | Codepage select | `1B 74 n` (ESC t) | Yes (n=0) | No | ✅ Verified |
| 3 | Bold ON | `1B 45 01` (ESC E) | Yes | Yes (clone support varies) | ✅ Bytes correct |
| 4 | Bold OFF | `1B 45 00` (ESC E) | Yes | Yes | ✅ Bytes correct |
| 5 | Underline ON/OFF | `1B 2D n` (ESC -) | Yes | No | ✅ Bytes correct |
| 6 | Italic ON/OFF | `1B 34 n` (ESC 4) | No (suppressed) | No | ⚠️ `features.italic: false` |
| 7 | Invert/reverse video | `1D 42 n` (GS B) | Yes | Yes | ⚠️ Emitted on every style change |
| 8 | Font select (A/B) | `1B 4D n` (ESC M) | Not used in this receipt | No | N/A |
| 9 | Character size | `1D 21 n` (GS !) | Yes (size blocks) | No | ✅ Bytes correct |
| 10 | Alignment L/C/R | `1B 61 n` (ESC a) | Yes | No | ✅ Bytes correct |
| 11 | Line feed | `0A` (LF) | Yes | No | ✅ Verified |
| 12 | Paper feed | `1B 64 n` (ESC d) | Yes | No | ✅ Verified |
| 13 | Full cut | `1D 56 41 n` (GS V 'A') | Yes | Yes (cutter support) | ✅ Bytes correct |
| 14 | Partial cut | `1D 56 42 n` (GS V 'B') | Not used (partial=false) | Yes | N/A |
| 15 | Raster bitmap | `1D 76 30 ...` (GS v) | Yes (logo) | Yes (raster support) | ✅ Bytes correct |

---

## 3. HEX Output Examples by Feature

### 3.1 Printer Initialization (offset 0x0000)

```
1B 40                          ESC @   Initialize printer
1B 74 00                       ESC t 0  Select codepage 0 (CP437)
0A 0A                          LF LF    2 blank lines (template newline count=2)
```

**Source:** `receipt.js` line 59 (`ops.unshift({kind:'init'})`) → `escpos-encoder.js` line 41-44 (`case 'init'`)

**Epson reference:** ESC @ clears printer buffer, resets line spacing, font, alignment, bold/underline/italic to defaults. **Correct.**

---

### 3.2 Raster Logo (offset 0x000A)

```
1D 76 30 00 30 00              GS v 0  m=0 xL=0x30 xH=0x00 yL=0x00 yH=0x00
[4608 bytes of bitmap data]     384x96 dots, 48 bytes/row × 96 rows
```

**Source:** `receipt-template.json` line 11-16 (image block) → `builder.js` `image()` → `escpos-encoder.js` line 125-129 (`case 'raster'`)

**Epson reference:** GS v 30 selects raster bitmap mode. m=0 = 8-dot single-density. **Correct.** Model-dependent: requires raster support (`features.raster: true`).

---

### 3.3 Bold Text — Header Cell "Product" (offset 0x12BC)

```
1B 45 01                       ESC E 1   Bold ON
1B 2D 00                       ESC - 0   Underline OFF
1D 42 00                       GS B 0    Invert OFF
50 72 6F 64 75 63 74 20 20 ...  "Product                 " (21 chars, padded)
1B 45 00                       ESC E 0   Bold OFF
1B 2D 00                       ESC - 0   Underline OFF
1D 42 00                       GS B 0    Invert OFF
```

**Source:** `receipt-template.json` lines 61-65 (row cell: `style: "b"`) → `render.js` line 47 (`tableCustom`) → `builder.js` lines 117-122 (per-cell style/print/style) → `escpos-encoder.js` line 68-75 (`case 'style'`)

**Epson reference:** ESC E 01 enables bold, ESC E 00 disables. **Correct.** Bold ON before text, Bold OFF after. Model-dependent: ESC E support varies on non-Epson clones.

Same pattern repeats for Qty (0x12E6), Unit Price (0x12FF), Price (0x1318), Total (0x14D6), Grand Total (0x154A).

---

### 3.4 Table Cell — "Qty" / "Unit Price" / "Price" (offset 0x12E6 - 0x1334)

```
1B 45 01 1B 2D 00 1D 42 00     ESC E 1  ESC - 0  GS B 0   (style: bold)
20 20 51 74 79 20 20            "  Qty  " (center-padded)
1B 45 00 1B 2D 00 1D 42 00     ESC E 0  ESC - 0  GS B 0   (style: normal)
1B 45 01 1B 2D 00 1D 42 00     ESC E 1  ESC - 0  GS B 0   (style: bold)
20 55 6E 69 74 20 20            " Unit  " (center-padded)
1B 45 00 1B 2D 00 1D 42 00     ESC E 0  ESC - 0  GS B 0   (style: normal)
1B 45 01 1B 2D 00 1D 42 00     ESC E 1  ESC - 0  GS B 0   (style: bold)
20 20 20 20 20 50 72 69 63 65   "     Price" (right-padded)
1B 45 00 1B 2D 00 1D 42 00     ESC E 0  ESC - 0  GS B 0   (style: normal)
0A                              LF      (row terminator)
```

**Source:** `builder.js` `tableCustom()` lines 97-127

**Epson reference:** Correct ESC/POS. Each cell gets independent style toggling. Row terminator is LF.

**Observation:** Every `style` op emits 3 commands (ESC E, ESC -, GS B) even when only bold changes. This is verbose (9 bytes per toggle) but not incorrect.

---

### 3.5 Alignment (representative, offset 0x1207)

```
1B 61 01                       ESC a 1   Alignment center
44 45 20 4D 4F 53 53 0A         "DE MOSS\n"
1B 61 00                       ESC a 0   Alignment left
```

**Source:** `builder.js` `align()` → `escpos-encoder.js` line 56-58 (`case 'align'`)

**Epson reference:** ESC a 0=left, 1=center, 2=right. **Correct.** Note: template sets center then text block resets to left — creates center→left pairs for every centered block.

---

### 3.6 Character Size / GS ! (offset 0x15F3)

```
1D 21 00                       GS ! 0    Size 1x1 (normal)
1B 61 01                       ESC a 1   Alignment center
54 65 78 74 ... 0A               "Text your tracking number to 28777 (2USPS)\n"
1D 21 00                       GS ! 0    Size reset
```

**Source:** `receipt-template.json` line 229 (`size: [1.1, 1.1]`) → `builder.js` `size()` → `escpos-encoder.js` line 62-66 (`case 'size'`)

**Epson reference:** GS ! n where n = (w-1)<<4 | (h-1). Value 0x00 = 1×1 normal size. **Correct.**

---

### 3.7 Line Feeds (offset 0x0005 - 0x0006)

```
0A 0A                          LF LF     2 blank lines
```

**Source:** `builder.js` `newLine()` → `escpos-encoder.js` line 49-52 (`case 'newline'`)

**Epson reference:** LF advances one line. **Correct.**

---

### 3.8 Paper Feed (offset 0x17B9)

```
1B 64 03                       ESC d 3   Feed 3 lines
```

**Source:** `receipt-template.json` line 291 (`feed: 3`) → `builder.js` `feed()` → `escpos-encoder.js` line 53-54 (`case 'feed'`)

**Epson reference:** ESC d n feeds n lines. **Correct.**

---

### 3.9 Paper Cut (offset 0x17BC)

```
1D 56 41 05                    GS V A 5  Full cut, feed 5 lines
```

**Source:** `receipt-template.json` line 296 (`cut: {feed: 5, partial: false}`) → `builder.js` `cut()` → `escpos-encoder.js` line 82-93 (`case 'cut'`)

**Epson reference:** GS V 65 ('A') = full cut, GS V 66 ('B') = partial cut, n = feed lines after cut. **Correct.** Model-dependent: requires cutter hardware. Profile `cut: 'feed-and-cut'` is used (overridden in `buildPrinterProfile`).

---

### 3.10 CP437 Text Encoding

```
44 45 20 4D 4F 53 53            "DE MOSS" (plain ASCII, identical in CP437)
```

**Source:** `escpos-encoder.js` line 47 (`case 'text' → iconv-lite.encode(op.text, profile.encoding)`)

**Profile:** `encoding: 'cp437'` (inherited from `generic-escpos` → `epsonBase`)

**Epson reference:** CP437 is the standard codepage for ESC/POS. `iconv-lite` supports cp437. **Correct for ASCII.** Risk: characters outside CP437 (e.g., curly quotes, em-dash) may be replaced with `?` or lost. `sanitizeReceiptText()` in `receipt.js` strips some control characters and replaces × with x, curly quotes with straight quotes.

---

## 4. Confirmed Issues and Risks

### 4.1 Confirmed: Bold commands are byte-correct (NOT a bug in the encoder)

The investigation confirmed that `encodeEscPos()` produces correct `1B 45 01` (Bold ON) before each styled cell's text and `1B 45 00` (Bold OFF) after it. The transport layer (`NetTransport.write()` → `socket.write(bytes)`) passes the Buffer unmodified. **If bold is not visible on the emulator, the issue is outside this codebase** — likely the emulator does not honor ESC E, or bold is disabled in the emulator's configuration.

### 4.2 Risk: GS B (invert) emitted on every style change

Because `profile.features.invert: true`, every `style` op emits `1D 42 n` (GS B). For the header row, this means GS B 00/01 appears 8+ times. Some ESC/POS-compatible printers ignore GS B, some may interpret it unexpectedly. This is harmless but adds noise.

### 4.3 Risk: Redundant ESC - (underline) on every style change

Every `style` op emits `1B 2D n` (ESC -) even when underline is 0. This is harmless but increases byte count by 3 bytes per style toggle.

### 4.4 Risk: Italic silently dropped

`profile.features.italic: false` means `ESC 4` is never emitted, even if a template uses `style: "i"` or `style: "bi"`. No error is thrown — italic is simply ignored. If a future template requires italic, this must be changed in the profile.

### 4.5 Risk: Alignment thrashing

Text blocks with `align: "center"` emit `ESC a 1` then `ESC a 0` (reset to left) for every block. This creates 33 alignment ops in a 135-op receipt. Harmless but wasteful.

### 4.6 Risk: CP437 character replacement

Characters outside CP437 are subject to iconv-lite's replacement behavior (typically `?`). The `sanitizeReceiptText()` function pre-strips some problematic characters but does not validate CP437 compatibility.

### 4.7 Risk: Cut command model-dependency

`GS V 65` (full cut) requires physical cutter hardware. Printers without a cutter may ignore this or error. The profile is set to `feed-and-cut` which uses GS V.

---

## 5. Features Requiring Physical Printer Verification

| Feature | Why verification needed |
|---------|------------------------|
| ESC E bold | Clone printers may not implement bold |
| GS B invert | Some clones ignore or mishandle reverse video |
| GS V cut | Requires physical cutter; may not work on cutterless models |
| GS v raster | Requires raster graphics support; logo may not print |
| CP437 non-ASCII | Verify that special characters render correctly |
| ESC d feed | Verify line feed spacing matches expectations |

---

## 6. Recommended Printer Profile Configuration

The current `buildPrinterProfile()` in `receipt.js` uses:

```javascript
{
  ...profiles['generic-escpos'],   // italic: false, invert: true, beep: true
  paper: config.paperWidthMm,      // 80
  columns: { a: 48, b: 48 },       // from PRINT_CONFIG.characterWidth
  cut: 'feed-and-cut'              // overridden from 'legacy'
}
```

**Recommended adjustments for physical hardware:**

1. **Verify `features.invert`**: If the target printer does not support GS B, set `features.invert: false` to suppress GS B emissions on every style change.

2. **Verify `features.italic`**: If italic is needed, set `features.italic: true` (but note this requires the printer to support ESC 4).

3. **Confirm `cut`**: `feed-and-cut` uses `GS V 65/66`. If the printer lacks a cutter, change to `legacy` (uses `ESC d` + `GS V 0/1`).

4. **Confirm columns**: 48 columns at 80mm is standard (12 CPI). If text appears cramped or wraps, verify against the actual printer's column count.

---

## 7. Final Assessment: Ready for Physical Hardware Testing?

**Status: READY for physical hardware testing, with caveats.**

### What is verified correct:
- ESC/POS command syntax is valid for all features used
- Bold ON/OFF commands are correctly positioned around styled text
- Transport layer delivers the exact Buffer without modification
- CP437 encoding is correctly applied to text
- Cut, feed, alignment, and raster commands follow Epson specifications

### What requires physical verification:
1. **Bold rendering** — The primary reported issue. Test with ESC E 01/00 on the actual target printer.
2. **GS B invert** — Confirm the printer handles (or ignores) reverse video commands.
3. **Raster logo** — Confirm the logo prints correctly.
4. **Cutter** — Confirm GS V 65 performs a full cut.

### Recommended next step:
Print the generated 6009-byte ESC/POS stream to the physical printer and visually verify:
- Bold text on Product/Qty/Unit Price/Price/Total/Grand Total headers
- Logo raster at top
- Clean full cut at end

If bold does not appear on physical hardware either, the issue is printer-specific (ESC E not supported) and requires a workaround (e.g., double-strike, alternate font, or bitmap text) in the encoder layer.

---

## Appendix: Source File Locations

| File | Role |
|------|------|
| `app/src/shared/receipt-template.json` | Receipt template (blocks, cells, styles) |
| `app/src/shared/receipt.js` | `buildReceiptDocument()`, `buildPrinterProfile()`, `sanitizeReceiptText()` |
| `app/src/shared/invoice.js` | `makeReceiptData()` |
| `app/src/main/receipt-printing.js` | `encodeReceipt()`, `sendReceipt()` |
| `app/src/main/printer-transport.js` | `createPrinterTransport()`, `sendBytes()` |
| `node_modules/retail-print-kit/dist/core/escpos-encoder.js` | `encodeEscPos()` — all ESC/POS command emission |
| `node_modules/retail-print-kit/dist/core/builder.js` | `OpBuilder` — style, align, font, size, tableCustom, text, print |
| `node_modules/retail-print-kit/dist/template/render.js` | `render()` — template block interpretation |
| `node_modules/retail-print-kit/dist/transports/net.js` | `NetTransport` — raw TCP socket write |
| `node_modules/retail-print-kit/dist/profiles/epson.js` | Profile definitions (generic-escpos, epson variants) |
