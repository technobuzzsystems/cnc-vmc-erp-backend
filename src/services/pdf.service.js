const PDFDocument = require('pdfkit');
const { Inquiry, Customer, Drawing, Estimation } = require('../models');
const routeCardService = require('./routeCard.service');
const billingService = require('./billing.service');

function getCompanyBranding() {
  return {
    name: process.env.COMPANY_NAME || 'CNC & VMC Precision Engineering Pvt. Ltd.',
    address: process.env.COMPANY_ADDRESS || 'MIDC Industrial Area, Pune, Maharashtra',
    gstin: process.env.COMPANY_GSTIN || '27AABCC1234D1Z5',
    phone: process.env.COMPANY_PHONE || '+91 9876543210',
    email: process.env.COMPANY_EMAIL || 'sales@cncvmcerp.com',
  };
}

function fmtMoney(val) {
  return `Rs. ${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function buildPdfBuffer(renderFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      renderFn(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function drawHeader(doc, title, docNumber, docDate) {
  const brand = getCompanyBranding();
  doc.rect(40, 35, 515, 62).fill('#1e293b');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(15).text(brand.name, 52, 46);
  doc.font('Helvetica').fontSize(8.5).fillColor('#cbd5e1')
    .text(`${brand.address} | GSTIN: ${brand.gstin}`, 52, 65)
    .text(`Phone: ${brand.phone} | Email: ${brand.email}`, 52, 77);

  doc.fillColor('#38bdf8').font('Helvetica-Bold').fontSize(13)
    .text(title, 350, 46, { width: 195, align: 'right' });
  doc.fillColor('#ffffff').font('Helvetica').fontSize(9)
    .text(`No: ${docNumber || '—'}`, 350, 64, { width: 195, align: 'right' })
    .text(`Date: ${fmtDate(docDate || new Date())}`, 350, 77, { width: 195, align: 'right' });

  doc.fillColor('#0f172a').y = 112;
}

function drawSectionTitle(doc, text) {
  if (doc.y > 730) doc.addPage();
  doc.moveDown(0.4);
  const y = doc.y;
  doc.rect(40, y, 515, 18).fill('#f1f5f9');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text(text, 48, y + 4);
  doc.y = y + 24;
}

function drawKeyValueGrid(doc, pairs) {
  doc.fontSize(9);
  const colW = 250;
  for (let i = 0; i < pairs.length; i += 2) {
    if (doc.y > 745) doc.addPage();
    const y = doc.y;
    const [k1, v1] = pairs[i];
    doc.font('Helvetica-Bold').fillColor('#475569').text(`${k1}:`, 45, y, { width: 100 });
    doc.font('Helvetica').fillColor('#0f172a').text(String(v1 ?? '—'), 145, y, { width: 145 });

    if (pairs[i + 1]) {
      const [k2, v2] = pairs[i + 1];
      doc.font('Helvetica-Bold').fillColor('#475569').text(`${k2}:`, 45 + colW + 10, y, { width: 105 });
      doc.font('Helvetica').fillColor('#0f172a').text(String(v2 ?? '—'), 150 + colW + 10, y, { width: 145 });
    }
    doc.y = y + 16;
  }
}

function drawSimpleTable(doc, headers, rows, colWidths) {
  if (doc.y > 700) doc.addPage();
  const startX = 40;
  let y = doc.y;

  doc.rect(startX, y, 515, 18).fill('#334155');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
  let x = startX + 4;
  headers.forEach((h, idx) => {
    doc.text(h, x, y + 5, { width: colWidths[idx] - 6 });
    x += colWidths[idx];
  });
  y += 20;

  doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a');
  rows.forEach((row, rIdx) => {
    if (y > 750) {
      doc.addPage();
      y = 45;
    }
    if (rIdx % 2 === 1) {
      doc.rect(startX, y - 2, 515, 17).fill('#f8fafc');
      doc.fillColor('#0f172a');
    }
    x = startX + 4;
    row.forEach((cell, cIdx) => {
      doc.text(String(cell ?? '—'), x, y + 2, { width: colWidths[cIdx] - 6, ellipsis: true });
      x += colWidths[cIdx];
    });
    y += 17;
  });

  doc.y = y + 6;
}

function drawFooter(doc, note = 'System Generated Document — CNC & VMC Manufacturing ERP') {
  doc.fontSize(8).fillColor('#64748b')
    .text(note, 40, 785, { width: 515, align: 'center' });
}

// ---------------------------------------------------------------------------
// 1. Stage 1: Quotation PDF
// ---------------------------------------------------------------------------
async function generateQuotationPdf(inquiryId) {
  const inquiry = await Inquiry.findByPk(inquiryId, {
    include: [
      { model: Customer, as: 'customer' },
      { model: Drawing, as: 'drawings' },
      { model: Estimation, as: 'estimations' },
    ],
  });
  if (!inquiry) {
    const err = new Error('Quotation / Inquiry not found');
    err.statusCode = 404;
    throw err;
  }

  const latestEst = (inquiry.estimations || []).sort((a, b) => b.id - a.id)[0] || {};
  const customerName = inquiry.customer?.company_name || inquiry.company_name || inquiry.customer_name || 'Valued Customer';

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(doc, 'QUOTATION', `${inquiry.inquiry_code} (Rev ${inquiry.revision_no || 1})`, inquiry.created_at);

    drawSectionTitle(doc, 'Customer & Part Details');
    drawKeyValueGrid(doc, [
      ['Customer', customerName],
      ['Contact', inquiry.customer?.contact_person || inquiry.customer_name || '—'],
      ['Phone', inquiry.customer?.mobile || inquiry.mobile || '—'],
      ['Email', inquiry.customer?.email || inquiry.email || '—'],
      ['GSTIN', inquiry.customer?.gst_number || inquiry.gst_number || '—'],
      ['Valid Until', fmtDate(inquiry.valid_until)],
      ['Part Name', inquiry.part_name || '—'],
      ['Part Number', inquiry.part_number || '—'],
      ['Material Grade', inquiry.material_grade || '—'],
      ['Quantity', `${latestEst.quantity || inquiry.quantity || 1} Nos`],
    ]);

    drawSectionTitle(doc, 'Cost Breakdown & Quoted Price');
    const costRows = [
      ['Raw Material', `${latestEst.rm_weight_kg || 0} kg @ ${fmtMoney(latestEst.rm_rate_per_kg)}/kg`, fmtMoney(latestEst.material_cost)],
      ['Heat Treatment (Optional)', 'In-House / Outsourced Thermal Process', fmtMoney(latestEst.heat_treatment_cost)],
      ['Rusting (Optional)', 'Anti-Rust / De-Rusting / Pickling', fmtMoney(latestEst.rusting_cost || latestEst.roughing_cost)],
      ['CNC Machining', `${latestEst.cnc_hours || 0} hrs @ ${fmtMoney(latestEst.cnc_rate)}/hr`, fmtMoney(latestEst.cnc_cost)],
      ['VMC Machining', `${latestEst.vmc_hours || 0} hrs @ ${fmtMoney(latestEst.vmc_rate)}/hr`, fmtMoney(latestEst.vmc_cost)],
      ['Surface Coating (Optional)', 'In-House / Outsourced Finishing', fmtMoney(latestEst.coating_cost)],
      ['Part Marking & Traceability', 'Laser / QR / Serial Marking', fmtMoney(latestEst.marking_cost)],
      ['Overheads', 'Shop-floor & Quality Overheads', fmtMoney(latestEst.overhead_cost)],
    ];
    drawSimpleTable(doc, ['Process / Cost Head', 'Basis / Details', 'Amount'], costRows, [180, 225, 110]);

    drawSectionTitle(doc, 'Commercial Summary');
    drawKeyValueGrid(doc, [
      ['Total Estimated Cost', fmtMoney(latestEst.total_estimated_cost)],
      ['Unit Price (Excl. GST)', fmtMoney(latestEst.unit_price)],
      ['Quoted Total (Excl. GST)', fmtMoney(latestEst.quoted_price)],
      ['Status', inquiry.status],
    ]);

    if (inquiry.notes) {
      drawSectionTitle(doc, 'Notes & Terms');
      doc.font('Helvetica').fontSize(9).fillColor('#334155').text(inquiry.notes, 45, doc.y, { width: 505 });
    }
    drawFooter(doc);
  });

  return { filename: `Quotation-${inquiry.inquiry_code}.pdf`, buffer };
}

// ---------------------------------------------------------------------------
// 2. Stage 2-11: Route Card / Job Card PDF
// ---------------------------------------------------------------------------
async function generateRouteCardPdf(routeCardId) {
  const card = await routeCardService.getRouteCardById(routeCardId);
  const plain = card.get({ plain: true });

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(doc, 'MANUFACTURING ROUTE CARD', plain.route_card_no, plain.created_at);

    drawSectionTitle(doc, 'Order & Part Identification');
    drawKeyValueGrid(doc, [
      ['Customer', plain.customer?.company_name || plain.customer_name],
      ['Customer PO No', plain.customer_po_no || '—'],
      ['Quote Ref', plain.quote_no || '—'],
      ['Target Due Date', fmtDate(plain.due_date)],
      ['Part Name', plain.part_name],
      ['Part Number', plain.part_number || '—'],
      ['Drawing / Rev', `${plain.drawing_no || '—'} / ${plain.drawing_rev || '—'}`],
      ['Priority', plain.priority],
      ['Qty (Ord / Good / Rej)', `${plain.quantity} / ${plain.good_qty} / ${plain.rejected_qty}`],
      ['Current Stage / Status', `${plain.current_stage} (${plain.status})`],
    ]);

    drawSectionTitle(doc, 'Stage 2 — Raw Material & Incoming QC');
    drawKeyValueGrid(doc, [
      ['Material Grade', plain.material_grade || plain.rmStock?.grade || '—'],
      ['Heat Number', plain.rm_heat_number || '—'],
      ['Batch Number', plain.rm_batch_number || '—'],
      ['Mill Test Cert No', plain.rm_test_cert_no || '—'],
      ['Issued Qty', plain.rm_issued_qty || '—'],
      ['RM QC Status', plain.rm_qc_status],
    ]);

    drawSectionTitle(doc, 'Stage 3 — Heat Treatment (Optional • In/Out Tracking)');
    drawKeyValueGrid(doc, [
      ['Required / Mode', plain.heat_treatment_required ? `YES (${plain.heat_treatment_mode})` : 'NO (SKIPPED)'],
      ['Vendor / Dept', plain.heatTreatmentVendor?.vendor_name || plain.heat_treatment_department || '—'],
      ['OUT Qty / Date', `${plain.heat_treatment_out_qty || 0} Nos | ${fmtDate(plain.heat_treatment_sent_at)}`],
      ['IN Qty / Date', `${plain.heat_treatment_in_qty || 0} Nos | ${fmtDate(plain.heat_treatment_returned_at)}`],
      ['Challan / Slip No', plain.heat_treatment_challan_no || '—'],
      ['HT Status / Cert', `${plain.heat_treatment_status} | ${plain.heat_treatment_cert_no || '—'}`],
    ]);
    if (plain.heat_treatment_required) {
      const htRows = (plain.heatTreatments || []).map((s) => [
        `#${s.step_order} ${s.process_name}`,
        s.enabled ? s.status : 'SKIPPED',
        s.temperature_c || '—',
        s.target_hardness || '—',
        s.actual_hardness || '—',
        s.batch_no || plain.heat_treatment_challan_no || '—',
      ]);
      drawSimpleTable(
        doc,
        ['Sub-Process', 'Status', 'Temp (°C)', 'Target HRC', 'Actual HRC', 'Batch / Challan'],
        htRows.length ? htRows : [['N/A', 'SKIPPED', '—', '—', '—', '—']],
        [135, 70, 65, 75, 75, 95]
      );
    }

    drawSectionTitle(doc, 'Stage 4 — Rusting (Optional • In/Out Tracking)');
    drawKeyValueGrid(doc, [
      ['Required / Type', plain.rusting_required ? `YES (${plain.rusting_type || 'Anti-Rust'})` : 'NO (SKIPPED)'],
      ['Mode / Party', plain.rusting_required ? `${plain.rusting_mode} — ${plain.rustingVendor?.vendor_name || plain.rusting_department || 'In-House'}` : '—'],
      ['OUT Qty / Date', plain.rusting_required ? `${plain.rusting_out_qty || 0} Nos | ${fmtDate(plain.rusting_sent_at)}` : '—'],
      ['IN Qty / Date', plain.rusting_required ? `${plain.rusting_in_qty || 0} Nos | ${fmtDate(plain.rusting_received_at)}` : '—'],
      ['Challan / Slip No', plain.rusting_challan_no || '—'],
      ['Rusting Status', plain.rusting_status],
    ]);

    drawSectionTitle(doc, 'Stages 5 & 6 — Machining Operation Logs (CNC / VMC)');
    const opRows = (plain.operationLogs || []).map((op) => [
      `${op.stage}${op.is_rework ? ' (RW)' : ''}`,
      op.machine_name || '—',
      op.operator_name || '—',
      `${op.run_time_mins || 0} min`,
      `${op.input_qty} -> ${op.output_qty}`,
      op.status,
    ]);
    drawSimpleTable(
      doc,
      ['Stage', 'Machine', 'Operator', 'Run Time', 'In -> Out Qty', 'Status'],
      opRows.length ? opRows : [['No machining logs yet', '—', '—', '—', '—', '—']],
      [95, 110, 100, 70, 75, 65]
    );

    drawSectionTitle(doc, 'Quality Gates (RM QC / CNC QC / VMC QC / Final Inspection)');
    const qcRows = (plain.qcLogs || []).map((q) => [
      q.qc_gate,
      q.decision,
      `${q.passed_qty} / ${q.rework_qty} / ${q.rejected_qty}`,
      q.inspector_name || '—',
      fmtDate(q.inspected_at),
    ]);
    drawSimpleTable(
      doc,
      ['QC Gate', 'Decision', 'Pass / RW / Rej', 'Inspector', 'Date'],
      qcRows.length ? qcRows : [['No QC entries yet', '—', '—', '—', '—']],
      [115, 75, 105, 125, 95]
    );

    drawSectionTitle(doc, 'Stages 7-10 — Coating (Optional • In/Out), Marking & Dispatch');
    drawKeyValueGrid(doc, [
      ['Coating Required / Type', plain.coating_required ? `YES — ${plain.coating_type || 'Coating'} (${plain.coating_mode})` : 'NO (SKIPPED)'],
      ['Coating OUT / IN', plain.coating_required ? `OUT ${plain.coating_out_qty || 0} (${fmtDate(plain.coating_sent_at)}) / IN ${plain.coating_in_qty || plain.coating_completed_qty || 0} (${fmtDate(plain.coating_received_at)})` : '—'],
      ['Final Inspection Cert', plain.final_inspection_cert_no || '—'],
      ['Marking Type', `${plain.marking_type || '—'} (${plain.marking_status})`],
      ['Serial Range', plain.marking_serial_from ? `${plain.marking_serial_from} to ${plain.marking_serial_to}` : '—'],
      ['Delivery Challan / GP', `${plain.challan_no || '—'} / ${plain.gate_pass_no || '—'}`],
      ['GST Invoice No', plain.invoice_no || '—'],
    ]);

    drawFooter(doc);
  });

  return { filename: `RouteCard-${plain.route_card_no}.pdf`, buffer };
}

// ---------------------------------------------------------------------------
// 3. Stage 3 / 4 / 7: In-House / Outsourced Job-Work Challan PDF (Heat Treatment, Rusting, Coating)
// ---------------------------------------------------------------------------
async function generateJobWorkChallanPdf(routeCardId, type = 'heat_treatment') {
  const card = await routeCardService.getRouteCardById(routeCardId);
  const plain = card.get({ plain: true });
  const normType = String(type || 'heat_treatment').toLowerCase();
  const isCoating = normType === 'coating';
  const isRusting = normType === 'rusting';

  const challanNo = isCoating
    ? plain.coating_challan_no || `CT-CHL-${plain.route_card_no}`
    : isRusting
    ? plain.rusting_challan_no || `RS-CHL-${plain.route_card_no}`
    : plain.heat_treatment_challan_no || `HT-CHL-${plain.route_card_no}`;

  const mode = isCoating ? plain.coating_mode : isRusting ? plain.rusting_mode : plain.heat_treatment_mode;
  const vendor = isCoating ? plain.coatingVendor : isRusting ? plain.rustingVendor : plain.heatTreatmentVendor;
  const dept = isCoating ? plain.coating_department : isRusting ? plain.rusting_department : plain.heat_treatment_department;
  const sentAt = isCoating ? plain.coating_sent_at : isRusting ? plain.rusting_sent_at : plain.heat_treatment_sent_at;
  const receivedAt = isCoating ? plain.coating_received_at : isRusting ? plain.rusting_received_at : plain.heat_treatment_returned_at;
  const outQty = isCoating
    ? plain.coating_out_qty || plain.good_qty || plain.quantity
    : isRusting
    ? plain.rusting_out_qty || plain.good_qty || plain.quantity
    : plain.heat_treatment_out_qty || plain.good_qty || plain.quantity;
  const inQty = isCoating
    ? plain.coating_in_qty || plain.coating_completed_qty || 0
    : isRusting
    ? plain.rusting_in_qty || 0
    : plain.heat_treatment_in_qty || 0;

  const title = isCoating
    ? mode === 'IN_HOUSE' ? 'COATING IN-HOUSE TRANSFER SLIP' : 'COATING JOB-WORK CHALLAN'
    : isRusting
    ? mode === 'IN_HOUSE' ? 'RUSTING IN-HOUSE TRANSFER SLIP' : 'RUSTING JOB-WORK CHALLAN'
    : mode === 'IN_HOUSE' ? 'HEAT TREAT IN-HOUSE SLIP' : 'HEAT TREAT JOB-WORK CHALLAN';

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(doc, title, challanNo, sentAt);

    drawSectionTitle(doc, 'Movement (IN / OUT) & Party Details');
    drawKeyValueGrid(doc, [
      ['Process Mode', mode === 'IN_HOUSE' ? 'IN-HOUSE DEPARTMENT' : 'OUTSOURCED VENDOR'],
      ['Vendor / Dept', vendor?.vendor_name || dept || (mode === 'IN_HOUSE' ? 'In-House Shop' : 'Outsourced Vendor')],
      ['Vendor GSTIN', vendor?.gst_number || '—'],
      ['Contact', vendor?.contact_person || vendor?.mobile || '—'],
      ['Route Card No', plain.route_card_no],
      ['Part Name / No', `${plain.part_name} (${plain.part_number || '—'})`],
      ['Material Grade', plain.material_grade || '—'],
      ['RM Heat No', plain.rm_heat_number || '—'],
      ['OUT Entry (Sent)', `${outQty} Nos on ${fmtDate(sentAt)}`],
      ['IN Entry (Received)', inQty ? `${inQty} Nos on ${fmtDate(receivedAt)}` : 'Pending Return / Receipt'],
      ['Pending Outside Qty', `${Math.max(0, Number(outQty || 0) - Number(inQty || 0))} Nos`],
      ['Balance Status', Math.max(0, Number(outQty || 0) - Number(inQty || 0)) > 0 ? 'PENDING RETURN' : 'SETTLED'],
    ]);

    if (isCoating) {
      drawSectionTitle(doc, 'Surface Coating Specification');
      drawKeyValueGrid(doc, [
        ['Coating Type', plain.coating_type || '—'],
        ['Batch No', plain.coating_batch_no || '—'],
        ['OUT Remarks', plain.coating_out_remarks || '—'],
        ['IN Remarks', plain.coating_in_remarks || '—'],
      ]);
    } else if (isRusting) {
      drawSectionTitle(doc, 'Rusting Treatment Specification');
      drawKeyValueGrid(doc, [
        ['Rusting Type', plain.rusting_type || '—'],
        ['Cost', fmtMoney(plain.rusting_cost)],
        ['OUT Remarks', plain.rusting_out_remarks || '—'],
        ['IN Remarks', plain.rusting_in_remarks || '—'],
      ]);
    } else {
      drawSectionTitle(doc, 'Heat Treatment Specification');
      const rows = (plain.heatTreatments || [])
        .filter((s) => s.enabled)
        .map((s) => [s.step_order, s.process_name, s.target_hardness || 'As per drawing', s.temperature_c || '—', s.status]);
      drawSimpleTable(doc, ['Step', 'Sub-Process', 'Target Hardness', 'Temp (°C)', 'Status'], rows, [45, 160, 130, 90, 90]);
    }

    doc.moveDown(2);
    doc.font('Helvetica-Bold').fontSize(9)
      .text('OUT Dispatched By: ___________________', 45, doc.y)
      .text('IN Received By: ___________________', 310, doc.y - 11);
    drawFooter(doc, mode === 'IN_HOUSE' ? 'Internal Process Movement Slip — CNC & VMC ERP' : 'Returnable Job-Work Challan — Not For Sale');
  });

  return { filename: `JobWorkChallan-${challanNo}.pdf`, buffer };
}

// ---------------------------------------------------------------------------
// 4. Stage 9: Final Inspection & QC Traceability Certificate PDF
// ---------------------------------------------------------------------------
async function generateQcCertificatePdf(routeCardId) {
  const trace = await routeCardService.getTraceability(routeCardId);

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(
      doc,
      'FINAL INSPECTION CERTIFICATE',
      trace.final_inspection.certificate_no || `FIC-${trace.route_card_no}`,
      trace.final_inspection.signed_off_at || new Date()
    );

    drawSectionTitle(doc, 'Customer, Order & Batch Traceability');
    drawKeyValueGrid(doc, [
      ['Customer', trace.customer_order.customer_name],
      ['Customer PO No', trace.customer_order.customer_po_no || '—'],
      ['Route Card No', trace.route_card_no],
      ['Part Name / No', `${trace.part.part_name} / ${trace.part.part_number || '—'}`],
      ['Drawing / Rev', `${trace.part.drawing_no || '—'} (${trace.part.drawing_rev || '—'})`],
      ['Material Grade', trace.raw_material.material_grade || '—'],
      ['RM Heat No', trace.raw_material.heat_number || '—'],
      ['RM Mill Test Cert', trace.raw_material.test_cert_no || '—'],
      ['Heat Treat Cert', trace.heat_treatment.test_cert_no || '—'],
      ['Serial Range', trace.marking_traceability.serial_from ? `${trace.marking_traceability.serial_from} to ${trace.marking_traceability.serial_to}` : '—'],
      ['Accepted Good Qty', `${trace.part.good_qty} Nos`],
      ['Rejected Qty', `${trace.part.rejected_qty} Nos`],
    ]);

    drawSectionTitle(doc, 'Quality Gate Verification History');
    const rows = (trace.quality_gates || []).map((q) => [
      q.qc_gate,
      q.decision,
      q.passed_qty,
      q.rejected_qty,
      q.inspector_name || '—',
      q.dimension_notes || 'Within tolerance',
    ]);
    drawSimpleTable(
      doc,
      ['Gate', 'Result', 'Passed', 'Rej', 'Inspector', 'Inspection Notes'],
      rows.length ? rows : [['FINAL_INSPECTION', trace.final_inspection.status, trace.part.good_qty, 0, '—', '—']],
      [95, 65, 45, 35, 105, 170]
    );

    drawSectionTitle(doc, 'Digital Quality Sign-Off');
    drawKeyValueGrid(doc, [
      ['Final QC Status', trace.final_inspection.status],
      ['Certificate No', trace.final_inspection.certificate_no || 'Pending'],
      ['QC Lead Sign-Off', trace.final_inspection.signed_off_by || 'Pending'],
      ['Sign-Off Timestamp', fmtDate(trace.final_inspection.signed_off_at)],
    ]);

    drawFooter(doc, 'Certified conforming to customer drawing & dimensional tolerances.');
  });

  return { filename: `QC-Certificate-${trace.route_card_no}.pdf`, buffer };
}

// ---------------------------------------------------------------------------
// 5. Stage 11: Packing List, Delivery Challan & Gate Pass PDF
// ---------------------------------------------------------------------------
async function generateDispatchPackPdf(routeCardId) {
  const card = await routeCardService.getRouteCardById(routeCardId);
  const plain = card.get({ plain: true });

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(
      doc,
      'DELIVERY CHALLAN / PACKING LIST',
      plain.challan_no || `DC-${plain.route_card_no}`,
      plain.dispatched_at || new Date()
    );

    drawSectionTitle(doc, 'Dispatch & Transport Reference');
    drawKeyValueGrid(doc, [
      ['Customer', plain.customer?.company_name || plain.customer_name],
      ['Delivery Address', plain.customer?.address || '—'],
      ['Customer PO No', plain.customer_po_no || '—'],
      ['Route Card No', plain.route_card_no],
      ['Packing List No', plain.packing_list_no || '—'],
      ['Gate Pass No', plain.gate_pass_no || '—'],
      ['GST Invoice No', plain.invoice_no || '—'],
      ['Transporter / Vehicle', `${plain.transporter_name || '—'} / ${plain.vehicle_no || '—'}`],
    ]);

    drawSectionTitle(doc, 'Packed Items & Traceability');
    drawSimpleTable(
      doc,
      ['Part Name', 'Part No', 'Heat No', 'Serial Range', 'Qty Dispatched'],
      [[
        plain.part_name,
        plain.part_number || '—',
        plain.rm_heat_number || '—',
        plain.marking_serial_from ? `${plain.marking_serial_from}..${plain.marking_serial_to}` : '—',
        `${plain.good_qty || plain.quantity} Nos`,
      ]],
      [150, 90, 95, 110, 70]
    );

    doc.moveDown(2);
    doc.font('Helvetica-Bold').fontSize(9)
      .text('Dispatched By: ___________________', 45, doc.y)
      .text('Security Gate Pass: ___________________', 220, doc.y - 11)
      .text('Receiver Sign: ___________________', 400, doc.y - 11);

    drawFooter(doc);
  });

  return { filename: `Dispatch-${plain.challan_no || plain.route_card_no}.pdf`, buffer };
}

// ---------------------------------------------------------------------------
// 6. Stage 11: GST Tax Invoice PDF
// ---------------------------------------------------------------------------
async function generateInvoicePdf(invoiceId) {
  const invoice = await billingService.getInvoiceById(invoiceId);
  if (!invoice) {
    const err = new Error('Invoice not found');
    err.statusCode = 404;
    throw err;
  }

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(doc, String(invoice.invoice_type || 'TAX INVOICE').toUpperCase(), invoice.invoice_number, invoice.invoice_date);

    drawSectionTitle(doc, 'Bill To & Dispatch Details');
    drawKeyValueGrid(doc, [
      ['Customer', invoice.customer?.company_name || invoice.customer?.name || '—'],
      ['Customer GSTIN', invoice.customer?.gst_number || '—'],
      ['Address', invoice.customer?.address || '—'],
      ['Due Date', fmtDate(invoice.due_date)],
      ['Delivery Challan No', invoice.challan_no || '—'],
      ['Packing List / GP', `${invoice.packing_list_no || '—'} / ${invoice.gate_pass_no || '—'}`],
      ['Transporter / Vehicle', `${invoice.transporter_name || '—'} / ${invoice.vehicle_no || '—'}`],
      ['Payment Status', invoice.status],
    ]);

    drawSectionTitle(doc, 'Line Items');
    const itemRows = (invoice.items || []).map((item, idx) => [
      idx + 1,
      item.item_name,
      item.hsn_code || '8483',
      `${item.quantity} ${item.unit || 'Nos'}`,
      fmtMoney(item.rate),
      fmtMoney(item.amount),
    ]);
    drawSimpleTable(
      doc,
      ['#', 'Description / Part', 'HSN', 'Qty', 'Rate', 'Taxable Amt'],
      itemRows.length ? itemRows : [[1, 'Precision Machined Components', '8483', '1', fmtMoney(invoice.subtotal), fmtMoney(invoice.subtotal)]],
      [25, 200, 55, 65, 80, 90]
    );

    drawSectionTitle(doc, 'GST Tax & Total Summary');
    drawKeyValueGrid(doc, [
      ['Subtotal / Taxable', fmtMoney(invoice.taxable_amount || invoice.subtotal)],
      ['Tax Rate', `${invoice.tax_rate_pct}%`],
      ['CGST', fmtMoney(invoice.cgst)],
      ['SGST', fmtMoney(invoice.sgst)],
      ['IGST', fmtMoney(invoice.igst)],
      ['Total Tax', fmtMoney(invoice.tax_amount)],
      ['Grand Total', fmtMoney(invoice.total_amount)],
      ['Balance Due', fmtMoney(invoice.balance_due)],
    ]);

    drawFooter(doc, 'This is a computer-generated GST Tax Invoice.');
  });

  return { filename: `Invoice-${invoice.invoice_number}.pdf`, buffer };
}

module.exports = {
  generateQuotationPdf,
  generateRouteCardPdf,
  generateJobWorkChallanPdf,
  generateQcCertificatePdf,
  generateDispatchPackPdf,
  generateInvoicePdf,
};
