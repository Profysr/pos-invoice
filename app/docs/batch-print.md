# Feature: Bulk Printing & Batch History

## 1. Objective

Add a complete Bulk Printing and Print History feature to the existing POS application.

Users must be able to:

- Upload a CSV file containing multiple receipt entries.
- Preview and validate all entries before printing e.g User click upload a csv file button, a modal open up with drag n drop and input file option, after input validate the csv and print it on a table. You can create similar SavedInvoicesPage Table, but we need a button to Batch Print or Print All in the modal, that would mark the pass or fail receipts.&#x20;
- Print all valid receipts in one operation via a zip.
- Automatically save every batch and its receipt records in SQLite.
- Access previous printing batches through Print History.
- Download individual receipts or complete batches as PDF.
- Download complete batches as ZIP.
- Reprint an entire batch or only failed receipts.

**Important:** Preserve all existing single-invoice functionality and reuse the existing receipt rendering and printing architecture.

## 2. Database Architecture

First inspect the existing SQLite schema and identify the primary key, receipt data structure, and persistence workflow of the existing `receipts` table.

Create only the following two tables, adapting naming conventions and data types to the existing schema.

### Table: print_batches

- id (primary key)
- batch_number (unique)
- created_at
- total_receipts
- successful_prints
- failed_prints
- status

### Table: batch_receipts

This is a relationship table connecting batches with existing receipt records.

- id (primary key)
- batch_id (foreign key referencing print_batches.id)
- receipt_id (foreign key referencing receipts.id)
- sequence_number

Requirements:

1. Do not duplicate receipt data in the batch tables.
2. Do not create a second receipt storage system.
3. Use existing receipt records as the source of truth.
4. Each batch can contain multiple receipts.
5. Each receipt must be linked to its original batch.
6. Add a unique constraint on (batch_id, receipt_id).
7. Preserve the original receipt ordering using sequence_number.
8. Use appropriate foreign key constraints.
9. Do not allow deletion of receipt records that are required by batch history.
10. Create batch and relationship records transactionally wherever possible.

Batch status:

- pending
- printing
- completed
- partially_failed
- failed

Use existing receipt print-status fields wherever possible instead of introducing duplicate status tracking.

## 3. Bulk Upload & Printing

Add a new navigation item: `Bulk Printing`.

When the user clicks Upload CSV:

1. Open a modal.
2. Provide drag-and-drop and file-selection options.
3. Provide a downloadable CSV template.
4. Parse the uploaded CSV.
5. Validate entries using existing receipt validation rules.
6. Display all parsed entries in a table similar to SavedInvoicesPage.
7. Display total, valid and invalid entry counts.
8. Display validation errors with corresponding CSV row numbers.
9. Provide a `Print All` button.

Only valid entries should be eligible for printing.

When the user clicks Print All:

1. Create one batch record.
2. Create the corresponding receipt records using the existing receipt persistence workflow.
3. Link every receipt to the batch through batch_receipts.
4. Preserve the CSV entry order.
5. Print receipts sequentially using the existing printing pipeline.
6. Update batch progress and success/failure counts.
7. Continue processing remaining receipts when an individual receipt fails.
8. Save the final batch status.

> **Implementation note (Dec 2026):** the batch is created *before* the first
> receipt prints. It is opened with the `printing` status and the number of
> receipts it is planned for; every receipt is linked into the batch, together
> with the running success/failure counters, as soon as it is stored. A run
> that is cancelled, or that hits a printer failure, stores the remaining
> receipts as `failed` so they stay in the batch and can be retried. A
> cancelled run leaves the batch `partially_failed`: it is incomplete, but
> still retryable and downloadable.
>
> If the app crashes mid-run, the batch is still `printing` on disk. The next
> start closes it from the receipts that were linked: `completed` when every
> planned receipt printed, `failed` when nothing printed, `partially_failed`
> when the run was interrupted.

Do not modify existing single-invoice printing functionality.

## 4. Print History

Add a new navigation item: `Print History`.

Display previously created batches, newest first.

Each batch should display:

- Batch number
- Creation date and time
- Total receipts
- Successful prints
- Failed prints
- Batch status

When a user opens a batch:

1. Retrieve its linked receipt IDs from batch_receipts.
2. JOIN with the existing receipts table.
3. Retrieve the original receipt information.
4. Display all receipts belonging to that batch.
5. Preserve the original CSV order.

For large batches, including 600 receipts, use pagination or efficient loading rather than unnecessarily loading the entire history into the UI.

## 5. PDF & ZIP Export

> **Implementation note (Dec 2026):** exports are PNG, not PDF. The receipts are
> rasterized in the main process with `retail-print-kit`'s `opsToPng()`, so the
> downloaded image matches the dot grid the printer produces. Electron's
> `webContents.printToPDF()` is no longer used. The ZIP contains one PNG per
> receipt; there is no batch summary file.

### Combined PDF

Allow users to download all receipts belonging to a selected batch as one combined PDF.

Requirements:

- Retrieve receipts using the batch relationship.
- Reuse the existing receipt rendering implementation.
- Use Electron's native webContents.printToPDF().
- Each receipt must start on a separate page.
- Preserve the existing receipt layout and dimensions.
- Support existing 58mm and 80mm receipt profiles.
- Generate PDFs on demand.
- Use Electron's native Save dialog.

### ZIP Export

Allow users to download the complete batch as a ZIP.

Expected structure:

Batch-001.zip
|
|-- Batch-Summary.pdf
|
|-- Receipts/
    |-- Receipt-001.pdf
    |-- Receipt-002.pdf
    |-- Receipt-003.pdf
    |-- ...

Requirements:

- Generate one PDF per receipt.
- Include a batch summary PDF.
- Include all receipts belonging to the selected batch.
- Preserve receipt ordering in filenames.
- Include failed receipts as historical records.
- Generate the ZIP on demand.
- Use an existing suitable ZIP library or add archiver/jszip if necessary.
- Clean temporary files after export.

Do not permanently store generated PDFs or ZIP files in SQLite.

## 2. Implementation Requirements

### Phase 1: Bulk Upload & Preview

Add a new navigation item: `Bulk Printing`.

Requirements:

1. Support CSV file upload.
2. Provide a downloadable CSV template with the exact required column names.
3. Parse uploaded entries into the existing receipt data structure.
4. Validate every entry using existing receipt validation rules.
5. Identify invalid entries and display their row numbers and validation errors.
6. Display a preview of all valid receipts before printing.
7. Show total entries, valid entries and invalid entries.
8. Allow users to cancel the operation before creating a batch.
9. Do not print automatically after uploading.

Only valid entries can be submitted for printing.

### Phase 2: Database & Batch Management

Use the existing SQLite database.

Create the following tables, adapting naming conventions to the existing project.

**Table: print_batches**

- id
- batch_number (unique)
- created_at
- total_receipts
- successful_prints
- failed_prints
- status

**Table: batch_receipts**

- id
- batch_id (foreign key)
- invoice_id (nullable, if applicable)
- receipt_data (complete JSON snapshot)
- print_status
- printed_at (nullable)
- attempt_count
- last_error (nullable)

Requirements:

1. Each bulk-print operation creates one unique batch.
2. Each receipt belongs to exactly one original batch.
3. Save a complete receipt-data snapshot before starting printing.
4. Never rely exclusively on invoice_id to regenerate historical receipts.
5. Preserve historical receipt data even if the original invoice is edited or deleted.
6. Use SQLite transactions when creating batches and their receipt records.
7. Update batch totals and status as printing progresses.
8. Enable foreign key enforcement.

Batch statuses:

- pending
- printing
- completed
- partially_failed
- failed

Individual receipt statuses:

- pending
- printing
- printed
- failed

### Phase 3: Sequential Bulk Printing

Reuse the existing receipt generation and printer transport layers.

Requirements:

1. Process receipts sequentially, not simultaneously.
2. Generate each receipt using its saved snapshot.
3. Send each receipt through the existing printing pipeline.
4. Update its status after the print operation returns.
5. Continue processing remaining receipts if one receipt fails.
6. Record the error for every failed receipt.
7. Update batch progress in the UI.
8. Display successful and failed counts.
9. Prevent accidental duplicate batch execution.
10. Handle application shutdown or unexpected interruption without losing saved batch data.

Do not automatically retry an ambiguous printer timeout because the receipt may already have printed. Mark it for manual review or retry.

**Printing status accuracy:** A successful TCP send must not be represented as confirmed physical printing. Use terminology that accurately reflects what the existing printer transport can verify.

### Phase 4: Print History

Add a new navigation item: `Print History`.

Display all saved batches, newest first.

Each batch must show:

- Batch number
- Creation date and time
- Total receipts
- Successful prints
- Failed prints
- Batch status

Available actions for each batch:

1. View batch details.
2. View individual receipt details.
3. Download individual receipt as PDF.
4. Download complete batch as one combined PDF.
5. Download complete batch as ZIP.
6. Reprint all receipts.
7. Retry failed receipts only.

Add pagination if necessary to avoid loading excessive history records at once.

### Phase 5: PDF Generation

Use Electron's native `webContents.printToPDF()` API.

Do not introduce a separate PDF-generation library unless the existing architecture requires it.

Requirements:

1. Reuse the existing receipt HTML/React rendering.
2. Generate PDFs using the saved historical receipt snapshots.
3. Support individual receipt PDF downloads.
4. Support combined PDF downloads for complete batches.
5. Each receipt must begin on a separate page in combined PDFs.
6. Preserve the existing receipt layout, typography, alignment, logo and spacing.
7. Configure page dimensions according to the selected receipt width (80mm or 58mm).
8. Avoid unnecessary A4-sized pages or margins.
9. Open a native Save dialog for the destination.
10. Generate PDFs on demand rather than storing permanent PDF files in SQLite.

For combined PDFs, use page breaks between receipts.

### Phase 6: ZIP Export

Use `archiver` or `jszip`, choosing whichever fits the existing project dependencies best.

ZIP structure:

Batch-B001.zip
|
\|-- Batch-Summary.pdf
|
\|-- Receipts/
\|-- Receipt-001.pdf
\|-- Receipt-002.pdf
\|-- Receipt-003.pdf

Requirements:

1. Generate an individual PDF for every receipt in the batch.
2. Include a batch summary PDF.
3. Include batch number, date, total receipts, successful prints and failed prints in the summary.
4. Use unique and predictable receipt filenames.
5. Include failed receipts as historical records, clearly identifying their print status.
6. Generate the ZIP on demand.
7. Allow the user to select the ZIP destination through Electron's Save dialog.
8. Clean up temporary files after export.

### Phase 7: Reprinting

Support two operations:

**Reprint Entire Batch**

- Load all original receipt snapshots.
- Preserve the original batch and receipt records.
- Send receipts sequentially through the existing printer pipeline.
- Record the new print result without overwriting the original historical outcome.

**Retry Failed Receipts**

- Select only receipts whose latest attempt failed.
- Reuse their saved receipt snapshots.
- Process them sequentially.
- Preserve previous attempt information.
- Update the current status and attempt count.

Do not create duplicate original invoices or modify existing invoice records.

## 3. UI Structure

Add these navigation items:

- New Invoice
- Saved Invoices
- Bulk Printing
- Print History

### Bulk Printing Screen

Include:

- CSV upload area
- Download CSV template
- Uploaded filename
- Entry validation summary
- Receipt preview table
- Invalid-row details
- Print All button
- Cancel button

During printing, display:

- Overall progress
- Current receipt number
- Successful count
- Failed count

### Print History Screen

Include:

- Batch list
- Batch status
- Receipt count
- Date and time
- Batch details
- PDF download
- ZIP download
- Reprint All
- Retry Failed

Maintain the application's existing UI design and component conventions.

## 4. Technical Constraints

- Keep the existing Electron + Vite + React architecture.
- Keep SQLite as the database.
- Reuse existing receipt rendering functions.
- Reuse existing ESC/POS printing and network transport.
- Preserve existing single-invoice printing.
- Follow the existing Electron main/preload/renderer IPC architecture.
- Keep filesystem access and native dialogs in Electron's main process.
- Do not expose Node.js or filesystem APIs directly to the renderer.
- Validate IPC inputs.
- Do not introduce unnecessary state-management or validation libraries.
- Do not store generated PDF or ZIP files permanently in the database.
- Keep all batch operations local and offline-capable.

## 5. Error Handling

Handle these scenarios:

- Invalid CSV structure.
- Missing required receipt fields.
- Duplicate or malformed entries.
- Printer unavailable.
- Printer connection timeout.
- Individual receipt printing failure.
- Application interruption during printing.
- PDF generation failure.
- ZIP generation failure.
- User cancellation of Save dialog.
- Missing historical receipt data.

Never delete historical records because an export or print operation fails.

## 6. Acceptance Criteria

The implementation is complete only when all the following work:

1. User can upload a CSV containing multiple receipt entries.
2. User can preview and validate entries before printing.
3. User can print all valid receipts sequentially.
4. Every batch is saved in SQLite.
5. Every receipt has its own historical data snapshot.
6. Print History displays previously created batches after application restart.
7. User can open historical receipt details.
8. User can download an individual receipt as PDF.
9. User can download an entire batch as a combined PDF.
10. User can download an entire batch as ZIP.
11. ZIP contains individual receipt PDFs and a batch summary PDF.
12. User can reprint an entire batch.
13. User can retry only failed receipts.
14. Historical receipt data remains unchanged after invoice edits.
15. Existing single-invoice creation, preview and printing continue to work.
16. All existing tests pass and new functionality has appropriate tests.

## 7. Execution Instructions

Implement the feature in the phase order specified above.

Before implementation:

1. Inspect the existing project structure.
2. Identify the current invoice schema, receipt data structure, receipt renderer, printing pipeline and Electron IPC architecture.
3. Verify how existing printing success and failure are reported.
4. Produce a short implementation mapping showing which existing files and modules will be reused or modified.

Then implement the phases sequentially.

After each phase:

- Run relevant tests.
- Fix regressions before proceeding.
- Report modified files.
- Report test results.

Do not rewrite working existing functionality or introduce unnecessary abstractions.

**Final deliverable:** A fully working Bulk Printing, Print History, PDF Export, ZIP Export and Reprinting workflow integrated into the existing POS application.
