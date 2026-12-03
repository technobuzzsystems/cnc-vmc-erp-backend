# CNC & VMC Manufacturing ERP — Backend API

11-Stage CNC & VMC Manufacturing ERP built with **Node.js, Express v5, PostgreSQL, Sequelize ORM, and PDFKit**.

## 11-Stage Workflow Implemented
1. **Quotation (Quote)** — Customer/Lead, CAD/STEP drawing upload, RM + Heat Treat + Roughing/CNC/VMC + Coating + Marking + Margin cost estimator, revisions, Quotation Email + PDF.
2. **Customer PO & Route Card** — 1-click convert approved Quote → Customer PO & auto-generated 11-stage Route Card with 5 Heat Treatment sub-processes.
3. **Raw Material (R.M.) + Incoming QC Gate** — Stock availability check, Vendor PO receipt directly into Heat-Number traceable `RawMaterialStock` + Ledger, RM QC Gate (Pass unlocks Heat Treat / Fail triggers Hold & Return to Vendor).
4. **Heat Treatment (5 Sub-Processes)** — Sequential 5-step tracking (Normalizing, Annealing, Hardening, Tempering, Stress Relieving) with In-House or Outsourced Vendor Job-Work Challan & Test Certificate.
5. **Roughing** — Machine, Operator, Start/End Time, Run Time & Output Qty logging.
6. **CNC Machining + CNC QC Gate** — Run-time & qty logging, CNC QC Gate (Pass → VMC, Rework → CNC loop, Reject → Scrap/Rejection Log).
7. **VMC Machining + VMC QC Gate** — Run-time & qty logging, VMC QC Gate (Pass → Coating, Rework → VMC loop, Reject → Scrap/Rejection Log).
8. **Coating** — In-House or Outsourced Vendor surface treatment, batch/challan & cost tracking.
9. **Final Inspection** — Dimensional, visual & coating quality check with digital sign-off & Final Inspection Certificate.
10. **Marking** — Part marking, serial number range & QR traceability payload prior to packing.
11. **Dispatch & Billing** — Packing List, Delivery Challan / Gate Pass, GST Tax Invoice (CGST/SGST/IGST), FIFO Advance Payment allocation, Email + WhatsApp notifications, Route Card closure.

## Quick Start
```bash
npm install
cp .env.example .env   # configure DB_NAME=cnc_vmc_erp, DB_USER, DB_PASS, SMTP & WhatsApp
npm run db:init        # creates database, runs 6 baseline migrations, seeds RBAC + demo data
npm run dev            # starts API on http://localhost:3000 (Swagger at /api-docs)
npm test               # runs 11-stage end-to-end API + PDF smoke test
```

## Server-Side PDF Endpoints (`/api/pdf`)
- `GET /api/pdf/quotation/:inquiryId`
- `GET /api/pdf/route-card/:id`
- `GET /api/pdf/job-work-challan/:id?type=heat_treatment|coating`
- `GET /api/pdf/qc-certificate/:id`
- `GET /api/pdf/dispatch/:id`
- `GET /api/pdf/invoice/:invoiceId`
