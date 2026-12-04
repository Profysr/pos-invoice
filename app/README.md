# Invoice Generator

This is a local Electron app that creates shipping receipts, stores them in SQLite, previews them, and prints them directly to an ESC/POS thermal printer over LAN or USB. Local-first Windows invoice and thermal receipt generator built with Electron, React, Mantine, and SQLite.

## Requirements

- Windows 10/11 x64
- Node.js 22.12 or newer
- npm

## Commands

```powershell
npm install
npm run dev
npm test
npm run build
npm run dist
```

`npm run dist` creates the Windows NSIS installer and portable executable under `release/`.

Local data is stored in Electron's `userData` directory. The SQLite database is at `database/invoices.sqlite`; it is never written inside the installation directory.

## Printing model

The app prints directly to ESC/POS thermal printers — there is **no Windows print dialog, no Windows printer selection, and no call to `webContents.print()`**. When the user clicks **Save & Print**, the app:

1. Validates the receipt.
2. Saves it to SQLite.
3. Builds one canonical set of `retail-print-kit` receipt operations.
4. Renders those operations for the on-screen preview (same operations as print).
5. Encodes the same operations as ESC/POS bytes.
6. Sends the bytes directly to the configured thermal printer:
   - LAN through `NetTransport` (raw TCP, port 9100).
   - USB through `UsbTransport`.
7. Records success or failure in the database.

A separate non-printing Save action is not provided — saving and printing are a single **Save & Print** step.

## Printer setup (Settings → Printer)

A single row in `printer_profiles` describes the printer. The connection type is either **LAN** or **USB** — there is no installed-printer (`system`) option.

### LAN printer

| Field             | Description                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| Connection type   | `network`                                                                                                          |
| Printer host / IP | The printer's IP address (read it from the printer's self-test page — hold Feed while powering on, on most models) |
| Port              | TCP port, normally `9100`                                                                                          |

There is no discovery on this path: a raw port-9100 printer is invisible to Windows. Type the IP directly. The **Test current settings** button opens the socket, sends a two-line ESC/POS test, and reports bytes sent or the exact socket error (timeout, refused, DNS) if it cannot connect.

### USB printer

| Field           | Description                                                                  |
| --------------- | ---------------------------------------------------------------------------- |
| Connection type | `usb`                                                                        |
| USB device      | Choose from the discovered USB printers (`productName` + `vendorId:productId`) |

Discovery lists every attached USB device that exposes a **bulk OUT endpoint** — the endpoint ESC/POS bytes are written to — and keeps the ones that are USB printer-class devices (interface class 7) or vendor-specific ESC/POS printers (interface class 255) from a known printer vendor. Vendor-specific printers such as the **Epson TM-T88VI** do not advertise the USB printer class, which is why class 7 alone finds nothing. Known vendor IDs: Epson `0x04b8`, Star Micronics `0x0519`, Bixolon `0x1504`, Citizen `0x1d90`. Prefer an Epson or Bixolon ESC/POS model.

A USB printer only shows up once Windows has given the device to **WinUSB** — see [USB setup on a new Windows machine](#usb-setup-on-a-new-windows-machine-native-usb).

## USB setup on a new Windows machine (native USB)

The app talks to the printer over **native USB** using `node-usb`. Windows must therefore hand the printer's USB interface to **WinUSB**. The Epson/Windows print driver (`usbprint.sys`) takes ownership of that interface instead, and while it owns it the app cannot see or claim the printer.

> You do **not** need the Epson Windows driver for this. It is only useful for printing to the printer from Windows (spooler) — and that stops working once WinUSB is installed. The app prints over USB itself, without Windows.

### What you need

- The app installed (or `npm install` + `npm run dev` from the `app` folder)
- The printer, its USB cable, paper, and power
- [Zadig](https://zadig.akeo.ie) — free, portable, no installation
- Administrator rights on the machine

### Step 1 — Connect and power the printer

1. Plug the USB cable into the printer and into the PC.
2. Turn the printer on and load paper.
3. Wait a few seconds for Windows to enumerate the device.

**What you should see:** Windows plays the usual device-connected sound; the printer is listed in Device Manager.

### Step 2 — Find the printer in Device Manager

1. Press `Win` + `X` → **Device Manager**.
2. Expand **Universal Serial Bus controllers**.
3. Look for an entry named after the printer, e.g. **TM-T88VI**.

The Epson TM-T88VI appears as:

```
USB\VID_04B8&PID_0202\<serial number>
```

Remember that line — you need the **device entry** (the one under Universal Serial Bus devices), not a printer queue. The PowerShell check in Step 5 prints the exact instance ID if you need it.

### Step 3 — Confirm the printer is in USB printer mode, not Virtual COM mode

Virtual COM (serial) printers cannot be used by the app's native USB transport. Check for these signs:

| What Device Manager shows | Meaning | Action |
| --- | --- | --- |
| **Universal Serial Bus controllers → TM-T88VI** | USB device mode (correct) | continue with Step 4 |
| **Universal Serial Bus controllers → EPSON USB Controller for TM/BA/EU Printers** | Epson's vendor-specific USB interface — also fine, it is the mode the TM-T88VI uses | continue with Step 4 |
| **Ports (COM & LPT) → USB-Serial CH340 / CP210x (COMx)** | Virtual COM mode | the app cannot use this natively; use the serial transport or reconfigure the printer's USB interface in the printer's own settings |
| **Printers → EPSON TM-T88V Receipt** | Windows print queue only | harmless; can be deleted later (Step 7) |

The TM-T88VI's USB interface is **vendor-specific (interface class 255)**, not USB printer class (7). That is normal for this model — the app supports both.

### Step 4 — Install WinUSB with Zadig

1. Close the app if it is running.
2. Download Zadig from <https://zadig.akeo.ie> and unzip it.
3. Right-click **zadig-x64.exe** → **Run as administrator**.
4. In the menu bar, click **Options → List All Devices**. *(Without this, Zadig only lists devices that have no driver installed, and your printer will not be there.)*
5. In the device dropdown, select the entry named **TM-T88VI** (not "USB Composite Device", not "EPSON USB Controller for TM/BA/EU Printers", not a "USB Printer" queue).
6. In the right-hand dropdown, select **WinUSB**.
7. Click **Install Driver**.
8. A warning appears — *"Are you sure you want to replace the driver?"* — click **Replace**.

**What you should see:** Zadig reports a successful installation.

### Step 5 — Verify the driver was really replaced

In Device Manager, under **Universal Serial Bus controllers**, the printer entry now shows **TM-T88VI** with **WinUSB** (or "Device with a WinUSB driver") in the second column.

Check it from PowerShell (run as administrator):

```powershell
$id = (Get-PnpDevice | Where-Object { $_.FriendlyName -eq 'TM-T88VI' }).InstanceId
Get-PnpDeviceProperty -InstanceId $id -KeyName DEVPKEY_Device_Service,DEVPKEY_Device_DriverProvider,DEVPKEY_Device_DriverInfPath
```

**What you should see:**

```
DEVPKEY_Device_Service         : WinUSB
DEVPKEY_Device_DriverProvider  : libwdi
DEVPKEY_Device_DriverInfPath   : oemNNN.inf
```

If it still says `TMUSB` or `EPSON`, the driver was not replaced — repeat Step 4 and make sure you picked the right Zadig row.

### Step 6 — Configure the printer in the app

1. Start the app.
2. Open **Settings → Printer**.
3. Set **Connection type** to **USB (native)**.
4. Click **Discover USB printers**.
5. Select the printer in the list — it shows as `TM-T88VI — 0x4b8:0x202`.
6. Click **Save**.
7. Click **Test current settings** — the printer prints two short lines.

**What you should see:** a green **Printer test succeeded** notification (*"Sent 38 bytes to USB 0x4b8:0x202."*) and two lines on the paper. The paper is **not** cut.

### Step 7 — Optional: remove the Epson Windows print queues

Windows-side printing over USB no longer works once WinUSB is installed. To clean up, open PowerShell as administrator:

```powershell
Remove-Printer -Name "EPSON TM-T88VI Receipt" -ErrorAction SilentlyContinue
Remove-Printer -Name "EPSON TM-T88V Receipt"   -ErrorAction SilentlyContinue
```

Optionally remove the now-unused Epson driver packages:

```powershell
pnputil /enum-drivers /class Printer        # list them first, note the oemNNN.inf names
pnputil /delete-driver oem27.inf /uninstall  # ea6instmt - Epson TMUSB receipt
pnputil /delete-driver oem214.inf /uninstall # tmusb64 - Epson TMUSB class driver
pnputil /delete-driver oem102.inf /uninstall # eaptm-t88v64 - Epson TM-T88V receipt
```

> **Never remove the WinUSB driver** (`libwdi`, the `oemNNN.inf` that shows `WinUSB` for the printer). Without it the app cannot reach the printer over USB. LAN printing is unaffected by all of this — the app talks to the printer over raw TCP port 9100.

### Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| *"No USB devices with a writable endpoint found…"* | The printer is still owned by the Epson/Windows print driver, or the wrong device was replaced in Zadig | Repeat Step 4, confirm the selected row is the one named `TM-T88VI`; re-run Step 5 |
| *"USB support is unavailable: the "usb" package could not be loaded"* | The native `usb` module is missing or was built for the wrong runtime | In the `app` folder run `npm install` then `npm run postinstall` (this rebuilds native modules for Electron) |
| *"Access denied" / `LIBUSB_ERROR_ACCESS` while opening the device | Another program holds the printer (Epson status monitor, Advanced Printer Driver, another print app) | Close those programs and retry |
| Test succeeds but nothing comes out | Printer off, cover open, or out of paper | Check the printer's error LED and feed paper |
| The printer is missing from the discovery list after the driver was replaced | The printer was unplugged/replugged and Windows re-assigned a driver | Unplug, replug, then re-check Step 5 |
| You need Windows printing back | The Epson driver was replaced | See below |

### Reverting to the Epson driver

1. Open Zadig as administrator → **Options → List All Devices**.
2. Select **TM-T88VI**.
3. In the driver dropdown choose the original Epson driver (e.g. *TM-T88VI Receipt*).
4. Click **Replace Driver** → **Replace**.

Alternatively, in Device Manager: right-click the printer under **Universal Serial Bus controllers** → **Uninstall device** → tick **Delete the driver software** → unplug and replug the printer → reinstall the Epson driver from the Epson installer. After reverting, the app's native USB path stops working until Zadig is used again.

## Paper width

| Field              | 80 mm | 58 mm |
| ------------------ | ----- | ----- |
| `paperWidthMm`     | 80    | 58    |
| `printableWidthMm` | 72    | 50    |
| `characterWidth`   | 48    | 32    |

Presets live in `src/shared/paper.js` and are derived on save. Dot density (8 dots/mm), encoding (CP437), cut (on), feed (2 lines) and timeout (5 s) stay in the profile row with fixed defaults.

## Preview and print use one canonical receipt

The on-screen preview and the ESC/POS print output originate from the same receipt operations (`src/shared/receipt.js`). All receipt layout — block order, alignment, column widths and the logo image — lives in `src/templates/*.json`, so it can be edited at the [retail-print-kit designer](https://arka162.github.io/retail-print-kit/designer/) and re-imported without touching source code. Two templates ship with the app — **Label Purchase Receipt** and **Label Scan Receipt** — and the user picks one in Settings → Receipt; `src/shared/receipt-templates.js` is the registry that maps the stored id to the layout document. Physical output cannot be guaranteed pixel-identical to a browser because browser fonts and printer fonts differ, but both outputs are generated from the same operations.

The chosen template is stored on the receipt row when the receipt is created, so printing, reprinting or downloading a saved receipt again reproduces the layout it was created with — changing the setting in Settings only affects receipts created afterwards. Receipts stored before templates became selectable use **Label Purchase Receipt**. A receipt whose template is no longer in the registry refuses to print with an error instead of silently printing in a different layout.

## Test print

**Save & Print** prints the receipt directly without a Windows dialog. Failed printing leaves the receipt saved with a `failed` print status and records the error in print history; successful printing records print history.

The **Test current settings** button in Settings exercises the same direct transport as Save & Print, without saving anything, so the connection can be verified before printing receipts. It prints **two short lines** (`PRINTER TEST OK` plus the connection target), not a full receipt, so it costs almost no paper.

## Virtual testing (no hardware required)

Automated tests print without Electron or physical hardware:

- A fake `Transport` (`tests/helpers/fake-transport.js`) records written bytes and supports configurable open/write/close failures, so exact ESC/POS payloads and failure paths can be asserted deterministically.
- A virtual LAN printer (`tests/helpers/virtual-lan-printer.js`) is a local TCP server on `127.0.0.1` that captures ESC/POS bytes, with accept/refuse/timeout/disconnect modes.
- LAN and USB paths produce identical receipt bytes.

There is no permanent virtual-printer mode in the production UI.

## Hardware acceptance (required before advertising USB)

Real hardware acceptance is still required before releasing LAN or USB support:

- Verify LAN printing over TCP port 9100: paper width, character grid, logo, text alignment, bolding, cut, and feed.
- Verify USB device discovery and selection, then repeat the physical checks over USB.
- Verify a Windows print dialog never appears.
- Verify failed printing leaves the receipt saved with a failed print status.
- Verify successful printing records print history.

USB support should not be advertised until USB hardware printing passes.

## Releasing an update

1. Bump the version in `package.json` (e.g. `1.0.0` → `1.0.2`).
2. Build the Windows installer:

   ```powershell
   npm run dist
   ```

3. Commit, tag, and push:

   ```powershell
   git add -A
   git commit -m "Release 1.0.1"
   git tag v1.0.1
   git push origin main --tags
   ```

4. Create the release at https://github.com/Profysr/pos-invoice/releases:
   - Tag version: `v1.0.1`
   - Attach `release/Invoice Generator Setup 1.0.1.exe` and `release/Invoice Generator Setup 1.0.1.exe.blockmap`.
   - Attach `release/latest.yml` (the update feed the app reads).
   - Set as the latest release and publish.

Users on the previous version will then see **Check for updates** at the bottom of the sidebar and can download and install the new version. Nothing downloads or installs on its own: the user clicks Check for updates, then Download update, then Restart & install.

## Optional: automate with GitHub Actions

If you want GitHub to build and publish releases automatically on every tag push, add a `.github/workflows/release.yml` workflow file. Ask me to generate one if you'd like.
