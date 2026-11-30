# LAN & USB Printer Transport Audit — `retail-print-kit`

**Application:** Electron receipt generator (invoice-gen)  
**Library:** retail-print-kit@0.4.1 (locally modified fork) + `usb@2.19.2` (node-usb)  
**Audit date:** 2026-11-30  
**Status:** Read-only audit — no implementation code modified, no transports replaced

---

## Scope

Validate both existing transports used by the app:

- **LAN** — `NetTransport` (`app/node_modules/retail-print-kit/dist/transports/net.js`)
- **USB** — `UsbTransport` (`app/node_modules/retail-print-kit/dist/transports/usb.js`)
- Shared path — `src/main/printer-transport.js` (`createPrinterTransport`, `sendBytes`), `src/main/receipt-printing.js` (`encodeReceipt`, `sendReceipt`), Electron IPC in `src/main/index.js`

Verified by reading the transport source and running the existing test suite (`npm test`): **106 pass / 10 fail**. All transport tests pass; the 10 failures are pre-existing and confined to receipt-document/preview/template "marker" tests — unrelated to LAN/USB printing.

---

## 1. LAN — Verified capabilities

| Requirement | Status | Evidence |
|---|---|---|
| Printer configuration: IP + port | ✅ | `createPrinterTransport` reads `networkHost`, `networkPort` (default 9100) from the profile (`printer-transport.js:14-18`). DB validates host required and port 1–65535 (`database.js:543-551`). |
| No auto-discovery (raw port 9100 invisible to Windows) | ✅ Documented | User types IP from the printer self-test page. `README.md:53`. |
| TCP connection with timeout | ✅ | `net.Socket.connect()` with `setTimeout(timeout, ...)` → reject on connect timeout; `once('error')` reject; `setTimeout(0)` after connect (`net.js:19-38`). |
| ESC/POS Buffer transmission, unmodified | ✅ | `socket.write(bytes)` passes the Buffer unmodified; no re-encoding (`net.js:39-53`). End-to-end test delivers exact bytes to a controlled TCP server (`receipt-printing.test.js:143-177`). |
| Connection closing | ✅ | `socket.end()` + `setTimeout(() => socket.destroy(), timeout).unref()` fallback; `close()` runs in `finally` via `sendBytes` (`printer-transport.js:43-49`, `net.js:59-70`). |
| Error handling & timeouts | ✅ | Connect timeout, write timeout (per-write timer), close timeout; original open/write error preserved over close error (`sendBytes`). |
| Main process + IPC | ✅ | `invoice:print`, `printer:test`, `batch:reprint`, `batch:retry-failed` all call `sendReceipt` → `createPrinterTransport` → `sendBytes` (`index.js:263-335`, `228-255`, `421-432`, `444-456`). |
| Single connection per print | ✅ | `sendReceipt` prints exactly once; test asserts exactly one TCP connection (`receipt-printing.test.js:172`). |
| Same ESC/POS encoder as USB | ✅ | Both call `encodeEscPos(ops, profile)` (`receipt-printing.js:14-16`). |

**LAN assessment:** Fully implemented and tested. No missing transport functionality.

---

## 2. USB — Verified capabilities

| Requirement | Status | Evidence |
|---|---|---|
| USB printer discovery | ✅ | `UsbTransport.list()` calls node-usb `getDeviceList()`, filters printer-class (class 7) devices via `isPrinter()`, maps to `{vendorId, productId}` (`usb.js:28-34`). Tested: `listUsbPrinters` returns entries (`receipt-printing.test.js:96-103`). |
| Device selection by vendor/product ID | ✅ | `open()` finds the device via `isPrinter(d, this.options)` matching `vendorId`/`productId` (`usb.js:38-40`). Factory passes profile IDs (`printer-transport.js:21-25`). |
| Windows + Epson USB driver compatibility | ✅ Partial | Uses native `usb` (node-usb) — **not** Virtual COM Port. Skips `detachKernelDriver` on Windows (`process.platform !== 'win32'` guard, `usb.js:45`), claims interface directly. Epson vendor ID `0x04b8` present in profiles (`profiles/epson.js:20,26,32`). |
| Native USB vs Virtual COM Port | ✅ Determined | **Native USB** via node-usb `endpoint.transfer(bytes)` on the OUT endpoint. Virtual COM Port printers are **not** supported by this transport. |
| ESC/POS Buffer transmission | ✅ | `endpoint.transfer(bytes)` on the claimed OUT endpoint (`usb.js:70-78`). |
| Connection lifecycle | ✅ | open → find device → `device.open()` → claim printer interface → claim OUT endpoint → attach `detach` listener; write → close → `removeListener('detach')` → `iface.release(true)` → `device.close()` (`usb.js:35-69`, `88-111`). |
| Error handling | ✅ | Throws "no USB printer found", "no interface", "no OUT endpoint"; detach errors swallowed; write/endpoint errors rejected (`usb.js:39-56`, `75-76`). |
| Dependency declared | ✅ | `usb@2.19.2` is a direct dependency (`package.json:53`). |

**USB assessment:** Transport implementation is correct and complete at the main-process level. **However**, it cannot be configured or selected through the app UI (see gaps below).

---

## 3. Common — Verified

| Requirement | Status | Evidence |
|---|---|---|
| Same ESC/POS encoder for both transports | ✅ | `encodeReceipt` → `encodeEscPos(ops, profile)` once, then `sendBytes` (`receipt-printing.js:14-32`). |
| Same receipt templates for both transports | ✅ | `buildReceiptDocument` reads `receipt-template.json`; transport-agnostic (`receipt.js`, `receipt-printing.js:15`). |
| Both via Electron Main Process + IPC | ✅ | All print paths run in main (`index.js` IPC handlers); renderer never touches transports directly. |
| No duplicate encoding | ✅ | Encode once per receipt; `printer:test` also encodes once (`index.js:244`). |
| No unnecessary dependencies | ✅ | `net` is Node built-in; `usb` is used only by `UsbTransport`. |

---

## 4. Missing functionality / gaps (USB)

These are **not** transport bugs — the `UsbTransport` itself is sound. They are **integration gaps** that prevent USB printing from being used through the app.

### Gap 1: No USB device-discovery UI
`src/renderer/src/settings/components/PrinterSettingsSection.jsx` hardcodes `connectionType: 'network'` and forces `usbVendorId: null, usbProductId: null` (`PrinterSettingsSection.jsx:14,31-32`). Its comment states "USB and company settings are out of scope for the MVP," yet `README.md:55-62` documents a USB device-selection UI ("Choose from discovered USB printer-class devices (vendorId:productId)"). The README and the implementation contradict each other.

### Gap 2: No IPC handler for USB discovery
`listUsbPrinters()` is exported from `printer-transport.js` but **no** `ipcMain.handle(...)` exposes it, and the renderer makes no `ipcRenderer.invoke(...)` call for USB (grep of `src/renderer` for `invoke|listUsb|usb:` found nothing). A user cannot discover or select a USB printer through the app.

### Gap 3: No way to persist a USB printer via Settings
`buildProfile` always nulls the USB IDs, so even if a user manually inserted a USB row into SQLite, the Settings UI cannot create or edit one. Printing *would* work if a USB profile exists in the DB (`invoice:print` uses `payload.printer ?? database.getPrinter('default')`), but there is no UI path to create it.

---

## 5. Compatibility issues & risks

| # | Issue | Severity | Notes |
|---|---|---|---|
| 1 | USB transport cannot be configured through the app | High | Transport works; discovery/selection/save UI and IPC are missing (Gaps 1–3). |
| 2 | README advertises USB UI that does not exist | Medium | `README.md:55-62` promises device discovery; Settings only offers LAN. |
| 3 | Native USB (not Virtual COM Port) — some USB printers won't be discovered | Medium | `isPrinter()` requires USB interface class 7 (printer class). Printers presenting as vendor-class or via a Virtual COM Port serial driver are invisible to this transport. Epson USB printers on Windows often bind a vendor driver that can block libusb interface claiming; code does not unload/release it on Windows. |
| 4 | `usb` native module on packaged Windows | Low/Medium | `usb@2.19.2` is a node-gyp native module. `postinstall` runs `electron-builder install-app-deps`; ABI/Electron rebuild must match, or `require('usb')` fails in production (`usb.js:5-11` surfaces a clear error). |
| 5 | USB is unidirectional in practice | Low | `sendBytes` never calls `read()`; IN endpoint is claimed but unused. Fine for ESC/POS streaming, no printer-status feedback. |
| 6 | LAN is raw TCP, no authentication/TLS | Informational | Expected for ESC/POS port 9100; nothing to change. |
| 7 | 10 pre-existing test failures | Informational (out of scope) | Failures are in receipt-document/preview/template "marker" tests, not in any transport test. All LAN/USB transport tests pass. |

---

## 6. Minimum required changes (audit only — do not modify)

To make USB printing actually usable, add (in order):

1. **IPC handler** in `src/main/index.js`: expose USB discovery, e.g. `ipcMain.handle('usb:list', listUsbPrinters)` (import `listUsbPrinters` from `./printer-transport.js`).
2. **Renderer UI** in `PrinterSettingsSection.jsx`: when `connectionType === 'usb'`, show a "Discover USB printers" button calling the new IPC handler, list `{vendorId, productId}` options, and bind `usbVendorId`/`usbProductId` to the form instead of hardcoding `null`. Stop nulling USB IDs in `buildProfile`.
3. **Update README** to match the implemented UI (or remove the USB device-selection section if USB remains out of scope for the MVP).
4. **(Optional, hardware) Physical USB acceptance:** verify real Epson (`0x04b8`) USB printing over native USB on Windows; confirm the printer's interface class is 7 and no vendor driver blocks claiming.

No changes are needed to `NetTransport`, `UsbTransport`, `printer-transport.js`, `receipt-printing.js`, or the encoder — all are verified correct.

---

## Appendix: source locations

| File | Role |
|---|---|
| `app/src/main/printer-transport.js` | `createPrinterTransport`, `listUsbPrinters`, `sendBytes` (open→write→close) |
| `app/src/main/receipt-printing.js` | `encodeReceipt`, `sendReceipt` (shared encode + send pipeline) |
| `app/src/main/index.js` | IPC handlers: `invoice:print`, `printer:test`, `printer:get/save`, batch reprint/retry |
| `app/src/renderer/src/settings/components/PrinterSettingsSection.jsx` | Settings UI (LAN only; USB hardcoded out) |
| `app/src/main/database.js` | `mapPrinter`, `getPrinter`, `savePrinter` (validates USB vendor/product IDs) |
| `app/src/shared/paper.js` | `defaultPrinterProfile` (defaults to `network`, port 9100) |
| `app/node_modules/retail-print-kit/dist/transports/net.js` | `NetTransport` — raw TCP port 9100 |
| `app/node_modules/retail-print-kit/dist/transports/usb.js` | `UsbTransport` — native node-usb |
| `app/node_modules/retail-print-kit/dist/profiles/epson.js` | Profiles incl. Epson vendor ID `0x04b8` |
| `app/tests/receipt-printing.test.js` | Transport factory, lifecycle, USB discovery, LAN end-to-end tests |
