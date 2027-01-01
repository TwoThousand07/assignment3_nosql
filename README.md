# Assignment 3 — Clinic Appointment System

MongoDB data-modeling project for Topic 4 using a synthetic outpatient clinic network.

## Deliverables

- `A3_Aitimov_Yerzhan_SE-2526.pdf` — report for LMS submission (11 pages total: title page plus 10 content pages).
- `docs/a3/report.docx` — editable report source.
- `docs/a3/report.md` — readable source text.
- `docs/a3/erd.png` and `docs/a3/crd.png` — diagram images included in the report.
- `docs/a3/erd.drawio` and `docs/a3/crd.drawio` — editable diagrams.net source files.
- `data/samples/` — one valid JSON sample document for each collection.

The assignment asks for planned schemas, indexes, sample documents, diagrams, and syntactically correct query examples. It does not require a running MongoDB database.

The report records the synthetic scenario assumptions and discloses AI assistance. Each student should review and revise their own section and prepare to defend the design decisions individually.

## Optional `mongosh` check

`mongosh` validation helper: `scripts/validate-mongosh.js`. It creates a uniquely named disposable database, inserts the five synthetic samples with BSON `ObjectId` and `Date` values, builds the planned indexes, and checks the ranked queries, the Subset update, and duplicate-slot rejection. It does not drop existing databases.

With a local MongoDB server running, execute from the repository root:

```sh
mongosh --file scripts/validate-mongosh.js "mongodb://127.0.0.1:27017"
```

For an Atlas deployment, replace the connection URI with a URI for a disposable development project. The script prints the test database name and a command to remove that database after inspection.
