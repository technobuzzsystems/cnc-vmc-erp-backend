const fs = require('fs');
const path = require('path');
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

function drawHeader(doc, title, docNumber, docDate, opts = {}) {
  const brand = getCompanyBranding();
  const displayName = opts.companyName || brand.name;
  const logoPath = path.join(__dirname, '../assets/ultramode-mark.png');
  const hasLogo = Boolean(opts.showLogo) && fs.existsSync(logoPath);

  doc.rect(40, 32, 515, 68).fill('#1e293b');

  if (hasLogo) {
    doc.image(logoPath, 50, 43, { fit: [42, 46], align: 'center', valign: 'center' });
  }

  const textX = hasLogo ? 102 : 52;
  const textW = hasLogo ? 300 : 280;

  // Left: Company Branding (strict width and single-line fields so lines never overlap)
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(13.5)
    .text(displayName, textX, 39, { width: textW, lineBreak: false, ellipsis: true });
  doc.font('Helvetica').fontSize(7.5).fillColor('#cbd5e1')
    .text(brand.address, textX, 57, { width: textW, lineBreak: false, ellipsis: true })
    .text(`GSTIN: ${brand.gstin}  |  Phone: ${brand.phone}`, textX, 69, { width: textW, lineBreak: false, ellipsis: true })
    .text(`Email: ${brand.email}`, textX, 81, { width: textW, lineBreak: false, ellipsis: true });

  // Right: Document Title, Number & Date (stacked cleanly with zero overlap)
  const titleFontSize = String(title || '').length > 24 ? 10.5 : 12;
  doc.fillColor('#38bdf8').font('Helvetica-Bold').fontSize(titleFontSize)
    .text(title, 338, 42, { width: 205, align: 'right', lineBreak: false });
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9)
    .text(`No: ${docNumber || '—'}`, 338, 61, { width: 205, align: 'right', lineBreak: false });
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(8.5)
    .text(`Date: ${fmtDate(docDate || new Date())}`, 338, 76, { width: 205, align: 'right', lineBreak: false });

  doc.fillColor('#0f172a').y = 114;
}

function drawSectionTitle(doc, text) {
  if (doc.y > 725) doc.addPage();
  doc.moveDown(0.35);
  const y = doc.y;
  doc.rect(40, y, 515, 18).fill('#f1f5f9');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text(text, 48, y + 4, { width: 500 });
  doc.y = y + 24;
}

function drawKeyValueGrid(doc, pairs) {
  doc.fontSize(8.8);
  const colW = 250;
  for (let i = 0; i < pairs.length; i += 2) {
    const [k1, v1Raw] = pairs[i];
    const v1 = String(v1Raw ?? '—');
    const v2 = pairs[i + 1] ? String(pairs[i + 1][1] ?? '—') : '';

    doc.font('Helvetica').fontSize(8.8);
    const h1 = doc.heightOfString(v1, { width: 145 });
    const h2 = pairs[i + 1] ? doc.heightOfString(v2, { width: 145 }) : 0;
    const rowHeight = Math.max(16, Math.ceil(Math.max(h1, h2)) + 5);

    if (doc.y + rowHeight > 760) doc.addPage();
    const y = doc.y;

    doc.font('Helvetica-Bold').fillColor('#475569').text(`${k1}:`, 45, y, { width: 98 });
    doc.font('Helvetica').fillColor('#0f172a').text(v1, 145, y, { width: 145 });

    if (pairs[i + 1]) {
      const [k2] = pairs[i + 1];
      doc.font('Helvetica-Bold').fillColor('#475569').text(`${k2}:`, 45 + colW + 10, y, { width: 103 });
      doc.font('Helvetica').fillColor('#0f172a').text(v2, 150 + colW + 10, y, { width: 145 });
    }
    doc.y = y + rowHeight;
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
    doc.text(h, x, y + 5, { width: colWidths[idx] - 6, lineBreak: false, ellipsis: true });
    x += colWidths[idx];
  });
  y += 20;

  doc.font('Helvetica').fontSize(8.3).fillColor('#0f172a');
  rows.forEach((row, rIdx) => {
    const heights = row.map((cell, cIdx) => doc.heightOfString(String(cell ?? '—'), { width: colWidths[cIdx] - 6 }));
    const rowH = Math.max(17, Math.ceil(Math.max(...heights)) + 5);

    if (y + rowH > 760) {
      doc.addPage();
      y = 45;
    }
    if (rIdx % 2 === 1) {
      doc.rect(startX, y - 2, 515, rowH).fill('#f8fafc');
      doc.fillColor('#0f172a');
    }
    x = startX + 4;
    row.forEach((cell, cIdx) => {
      doc.text(String(cell ?? '—'), x, y + 2, { width: colWidths[cIdx] - 6 });
      x += colWidths[cIdx];
    });
    y += rowH;
  });

  doc.y = y + 6;
}

function drawFooter(doc, note = 'System Generated Document — CNC & VMC Manufacturing ERP') {
  doc.fontSize(8).fillColor('#64748b')
    .text(note, 40, 785, { width: 515, align: 'center' });
}

function fmtCurrency(val, currency = 'INR') {
  const n = Number(val || 0);
  if (currency === 'USD') {
    return `$ ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (currency === 'EUR') {
    return `EUR ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return fmtMoney(n);
}

// ---------------------------------------------------------------------------
// 1. Stage 1: Quotation PDF (Supports Single-Part & Multi-Part Assembly BOM + Multi-Currency)
// ---------------------------------------------------------------------------
async function generateQuotationPdf(inquiryId, options = {}) {
  return generateOrderConfirmationPdf(inquiryId, { ...options, isQuotation: true });
}

// Legacy cost-breakdown renderer retained unused below only if needed
async function generateQuotationBreakdownPdf_unused(inquiryId) {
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
  const breakdown = latestEst.cost_breakdown || null;
  const items = Array.isArray(breakdown?.items) ? breakdown.items : [];
  const isAssembly = (breakdown?.quote_type || inquiry.quote_type) === 'ASSEMBLY' || items.length > 1;
  const currency = breakdown?.currency || latestEst.currency || 'INR';
  const exchangeRate = Number(breakdown?.exchange_rate || latestEst.exchange_rate || 1) || 1;
  const isForeign = currency !== 'INR' && exchangeRate > 0;
  const customerName = inquiry.customer?.company_name || inquiry.company_name || inquiry.customer_name || 'Valued Customer';
  const qty = Number(latestEst.quantity || inquiry.quantity || 1);

  const buffer = await buildPdfBuffer((doc) => {
    const isExportQuote = String(inquiry.process_flow?.quotation_format || 'DOMESTIC').toUpperCase() === 'EXPORT';
    drawHeader(
      doc,
      isExportQuote
        ? (isAssembly ? 'EXPORT ASSEMBLY QUOTATION' : 'EXPORT QUOTATION')
        : (isAssembly ? 'ASSEMBLY QUOTATION' : 'QUOTATION'),
      `${inquiry.inquiry_code} (Rev ${inquiry.revision_no || 1})`,
      inquiry.created_at,
      { companyName: 'ULTRAMODE ENGINEERING', showLogo: true }
    );

    drawSectionTitle(doc, isAssembly ? 'Customer & Assembly Details' : 'Customer & Part Details');
    drawKeyValueGrid(doc, [
      ['Customer', customerName],
      ['Contact', inquiry.customer?.contact_person || inquiry.customer_name || '—'],
      ['Phone', inquiry.customer?.mobile || inquiry.mobile || '—'],
      ['Email', inquiry.customer?.email || inquiry.email || '—'],
      ['GSTIN', inquiry.customer?.gst_number || inquiry.gst_number || '—'],
      ['Valid Until', fmtDate(inquiry.valid_until)],
      [isAssembly ? 'Assembly Name' : 'Part Name', inquiry.part_name || '—'],
      [isAssembly ? 'Assembly / Drg No' : 'Part Number', inquiry.part_number || '—'],
      ['Material / Type', isAssembly ? `${items.length || 1} Sub-Part(s) BOM` : inquiry.material_grade || '—'],
      ['Quoted Quantity', `${qty} ${isAssembly ? 'Assembly(s)' : 'Nos'}`],
    ]);

    // Show Process Routing Sequence if configured (including repeated passes e.g. CNC #1 -> HT -> CNC #2 -> VMC -> CNC #3)
    const flowSteps = Array.isArray(inquiry.process_flow?.steps) ? inquiry.process_flow.steps : [];
    if (flowSteps.length > 0) {
      drawSectionTitle(doc, 'Manufacturing Process Routing Sequence');
      const routeText = ['R.M. + QC', ...flowSteps.map((s, idx) => `${idx + 1}. ${s.label || s.stage}`), 'Final QC & Dispatch'].join('  ->  ');
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1e293b').text(routeText, 45, doc.y, { width: 505 });
      doc.moveDown(0.35);
    }

    if (isAssembly && items.length > 0) {
      drawSectionTitle(doc, 'Assembly Bill of Materials (BOM) & Part-Wise Costing');
      const bomRows = items.map((it, idx) => {
        const procCost =
          Number(it.cnc_cost || 0) +
          Number(it.vmc_cost || 0) +
          Number(it.heat_treatment_cost || 0) +
          Number(it.rusting_cost || 0) +
          Number(it.coating_cost || 0) +
          Number(it.other_ops_cost || 0) +
          Number(it.marking_cost || 0) +
          Number(it.bought_out_cost || 0);
        const ovhAndProfit =
          Number(it.rm_addons_cost || 0) +
          Number(it.rejection_cost || 0) +
          Number(it.fg_transport_cost || 0) +
          Number(it.packing_cost || 0) +
          Number(it.profit_cost || 0);
        const unitInr = Number(it.item_unit_rate_inr || 0);
        const lineInr = Number(it.line_total_inr || 0);
        return [
          `${idx + 1}`,
          `${it.part_name || 'Sub-Part'}${it.drawing_no || it.part_number ? `\n(${it.drawing_no || it.part_number})` : ''}`,
          `${it.material_grade || '—'}${it.size_text ? `\n${it.size_text}` : ''}`,
          `${it.qty_per_assembly || 1}`,
          fmtMoney(it.net_rm_cost || 0),
          fmtMoney(procCost + ovhAndProfit),
          isForeign ? `${fmtCurrency(unitInr / exchangeRate, currency)}\n(${fmtMoney(unitInr)})` : fmtMoney(unitInr),
          isForeign ? `${fmtCurrency(lineInr / exchangeRate, currency)}\n(${fmtMoney(lineInr)})` : fmtMoney(lineInr),
        ];
      });
      drawSimpleTable(
        doc,
        ['#', 'Sub-Part / Drawing', 'Material / Size', 'Qty', 'Net RM', 'Ops + Ovh', 'Rate / Pc', 'Line Total'],
        bomRows,
        [22, 118, 80, 28, 62, 67, 68, 70]
      );
    } else if (items.length === 1) {
      const it = items[0];
      const ovh = breakdown?.overheads || {};
      drawSectionTitle(doc, 'Cost Breakdown & Process Summary (Per Piece)');
      const costRows = [];
      const hasHiddenScrap = Number(it.scrap_weight_kg || 0) > 0 && Number(it.scrap_rate_per_kg || 0) > 0;
      const rmBasis =
        it.rm_mode === 'DIRECT'
          ? 'Direct Raw Material Entry'
          : hasHiddenScrap
            ? `${it.raw_weight_kg || 0} kg (Material Grade Basis)`
            : `${it.raw_weight_kg || 0} kg @ ${fmtMoney(it.rm_rate_per_kg)}/kg`;
      costRows.push(['Raw Material', rmBasis, fmtMoney(it.net_rm_cost || 0)]);
      if (Number(it.rm_addons_cost || 0) > 0) {
        costRows.push([
          'RM Overheads (Trans/Test/Cut)',
          `Trans ${ovh.rm_transport_pct || 0}% + Test ${ovh.rm_testing_pct || 0}% + Conv ${ovh.rm_conversion_pct || 0}% + Cut ${ovh.rm_cutting_pct || 0}%`,
          fmtMoney(it.rm_addons_cost),
        ]);
      }

      if (Array.isArray(it.step_costs) && it.step_costs.length > 0) {
        for (const sc of it.step_costs) {
          const basis =
            sc.stage === 'CNC_QC' || sc.stage === 'VMC_QC'
              ? sc.calc_mode === 'DIRECT'
                ? 'Direct Estimate'
                : `${sc.mins || 0} mins @ ${fmtMoney(sc.rate_per_min)}/min`
              : sc.stage === 'HEAT_TREATMENT'
                ? sc.calc_mode === 'WEIGHT'
                  ? `${it.raw_weight_kg || 0} kg @ ${fmtMoney(sc.weight_rate_per_kg)}/kg`
                  : 'Direct Estimate'
                : 'Selected Process Step';
          costRows.push([`Step ${sc.step_no}: ${sc.label}`, basis, fmtMoney(sc.cost || 0)]);
        }
      } else {
        if (Number(it.heat_treatment_cost || 0) > 0) {
          costRows.push([
            'Heat Treatment',
            it.ht_mode === 'WEIGHT' ? `${it.raw_weight_kg || 0} kg @ ${fmtMoney(it.ht_rate_per_kg)}/kg` : 'Direct Estimate',
            fmtMoney(it.heat_treatment_cost),
          ]);
        }
        if (Number(it.rusting_cost || 0) > 0) {
          costRows.push(['Rusting / Surface Prep', 'Selected Process', fmtMoney(it.rusting_cost)]);
        }
        if (Number(it.cnc_cost || 0) > 0) {
          costRows.push([
            'CNC Machining',
            it.cnc_mode === 'DIRECT' ? 'Direct Estimate' : `${it.cnc_mins || 0} mins @ ${fmtMoney(it.cnc_rate_per_min)}/min`,
            fmtMoney(it.cnc_cost),
          ]);
        }
        if (Number(it.vmc_cost || 0) > 0) {
          costRows.push([
            'VMC Machining',
            it.vmc_mode === 'DIRECT' ? 'Direct Estimate' : `${it.vmc_mins || 0} mins @ ${fmtMoney(it.vmc_rate_per_min)}/min`,
            fmtMoney(it.vmc_cost),
          ]);
        }
        if (Number(it.coating_cost || 0) > 0) {
          costRows.push(['Surface Coating / Plating', 'Selected Process', fmtMoney(it.coating_cost)]);
        }
      }
      if (Number(it.other_ops_cost || 0) > 0) {
        costRows.push([it.other_ops_label || 'Other Machining / Special Ops', 'Milling / Grinding / Drilling / Special', fmtMoney(it.other_ops_cost)]);
      }
      if (Number(it.marking_cost || 0) > 0) {
        costRows.push(['Part Marking & Traceability', 'Laser / QR / Serial Marking', fmtMoney(it.marking_cost)]);
      }
      const totalOvh = Number(it.rejection_cost || 0) + Number(it.fg_transport_cost || 0) + Number(it.packing_cost || 0);
      if (totalOvh > 0) {
        costRows.push([
          'Overheads (Rej / FG Trans / Pack)',
          `Rej ${ovh.rejection_pct || 0}% + FG Trans ${ovh.fg_transport_pct || 0}% + Pack ${ovh.packing_pct || 0}%`,
          fmtMoney(totalOvh),
        ]);
      }
      if (Number(it.bought_out_cost || 0) > 0) {
        costRows.push(['Bought-Out Items', 'Standard hardware / springs / seals', fmtMoney(it.bought_out_cost)]);
      }
      drawSimpleTable(doc, ['Process / Cost Head', 'Basis / Details', 'Per Pc (INR)'], costRows, [180, 225, 110]);
    } else {
      // Legacy fallback for older quotations without cost_breakdown
      drawSectionTitle(doc, 'Cost Breakdown & Quoted Price');
      const costRows = [
        ['Raw Material', `${latestEst.rm_weight_kg || 0} kg @ ${fmtMoney(latestEst.rm_rate_per_kg)}/kg`, fmtMoney(latestEst.material_cost)],
      ];
      if (Number(latestEst.heat_treatment_cost || 0) > 0) {
        costRows.push(['Heat Treatment', 'In-House / Outsourced Thermal Process', fmtMoney(latestEst.heat_treatment_cost)]);
      }
      if (Number(latestEst.rusting_cost || latestEst.roughing_cost || 0) > 0) {
        costRows.push(['Rusting', 'Anti-Rust / De-Rusting / Pickling', fmtMoney(latestEst.rusting_cost || latestEst.roughing_cost)]);
      }
      if (Number(latestEst.cnc_cost || 0) > 0) {
        costRows.push(['CNC Machining', `${latestEst.cnc_hours || 0} hrs @ ${fmtMoney(latestEst.cnc_rate)}/hr`, fmtMoney(latestEst.cnc_cost)]);
      }
      if (Number(latestEst.vmc_cost || 0) > 0) {
        costRows.push(['VMC Machining', `${latestEst.vmc_hours || 0} hrs @ ${fmtMoney(latestEst.vmc_rate)}/hr`, fmtMoney(latestEst.vmc_cost)]);
      }
      if (Number(latestEst.coating_cost || 0) > 0) {
        costRows.push(['Surface Coating', 'In-House / Outsourced Finishing', fmtMoney(latestEst.coating_cost)]);
      }
      if (Number(latestEst.marking_cost || 0) > 0) {
        costRows.push(['Part Marking & Traceability', 'Laser / QR / Serial Marking', fmtMoney(latestEst.marking_cost)]);
      }
      if (Number(latestEst.overhead_cost || 0) > 0) {
        costRows.push(['Overheads', 'Shop-floor & Quality Overheads', fmtMoney(latestEst.overhead_cost)]);
      }
      drawSimpleTable(doc, ['Process / Cost Head', 'Basis / Details', 'Amount'], costRows, [180, 225, 110]);
    }

    drawSectionTitle(doc, 'Commercial Summary');
    const summaryPairs = [
      [isAssembly ? 'Per Assembly Price (INR)' : 'Unit Price (INR, Excl. GST)', fmtMoney(latestEst.unit_price)],
      ['Quoted Total (INR, Excl. GST)', fmtMoney(latestEst.quoted_price)],
    ];
    if (isForeign) {
      summaryPairs.push(
        [
          isAssembly ? `Per Assembly (${currency})` : `Unit Price (${currency})`,
          `${fmtCurrency(Number(latestEst.unit_price || 0) / exchangeRate, currency)} (@ Rs.${exchangeRate})`,
        ],
        [
          `Quoted Total (${currency})`,
          fmtCurrency(Number(latestEst.quoted_price || 0) / exchangeRate, currency),
        ]
      );
    }
    summaryPairs.push(
      ['Quantity', `${qty} ${isAssembly ? 'Assembly(s)' : 'Nos'}`],
      ['Status', inquiry.status]
    );
    drawKeyValueGrid(doc, summaryPairs);

    if (inquiry.notes) {
      drawSectionTitle(doc, 'Notes & Terms');
      doc.font('Helvetica').fontSize(9).fillColor('#334155').text(inquiry.notes, 45, doc.y, { width: 505 });
    }
    drawFooter(doc);
  });

  return { filename: `Quotation-${inquiry.inquiry_code}.pdf`, buffer };
}

async function generateMergedQuotationsPdf(idsParam) {
  const rawIds = String(idsParam || '')
    .split(',')
    .map((v) => parseInt(v.trim(), 10))
    .filter((n) => Number.isInteger(n) && n > 0);
  const uniqueIds = [...new Set(rawIds)];

  if (!uniqueIds.length) {
    const err = new Error('Please provide valid quotation IDs to merge.');
    err.statusCode = 400;
    throw err;
  }

  const found = await Inquiry.findAll({
    where: { id: uniqueIds },
    include: [
      { model: Customer, as: 'customer' },
      { model: Estimation, as: 'estimations' },
    ],
  });

  const byId = new Map(found.map((q) => [q.id, q]));
  const inquiries = uniqueIds.map((id) => byId.get(id)).filter(Boolean);

  if (!inquiries.length) {
    const err = new Error('Selected quotations were not found.');
    err.statusCode = 404;
    throw err;
  }

  const custKey = (q) =>
    q.customer_id
      ? `id:${q.customer_id}`
      : `name:${String(q.customer?.company_name || q.company_name || q.customer_name || '').trim().toLowerCase()}`;

  const firstKey = custKey(inquiries[0]);
  if (inquiries.some((q) => custKey(q) !== firstKey)) {
    const err = new Error('Selected quotations belong to different customers.');
    err.statusCode = 400;
    throw err;
  }

  const first = inquiries[0];
  const customerName = first.customer?.company_name || first.company_name || first.customer_name || 'Valued Customer';

  let grandTotalInr = 0;
  let totalQty = 0;

  const summaryRows = inquiries.map((inq, idx) => {
    const latestEst = [...(inq.estimations || [])].sort((a, b) => b.id - a.id)[0] || {};
    const breakdown = latestEst.cost_breakdown || null;
    const currency = breakdown?.currency || latestEst.currency || 'INR';
    const exchangeRate = Number(breakdown?.exchange_rate || latestEst.exchange_rate || 1) || 1;
    const isForeign = currency !== 'INR' && exchangeRate > 0;
    const qty = Number(latestEst.quantity || inq.quantity || 1);
    const unitPriceInr = Number(latestEst.unit_price || 0);
    const quotedTotalInr = Number(latestEst.quoted_price || unitPriceInr * qty || 0);

    grandTotalInr += quotedTotalInr;
    totalQty += qty;

    const partText = [inq.part_name || '—', inq.part_number ? `(${inq.part_number})` : ''].filter(Boolean).join('\n');
    const unitDisplay = isForeign
      ? `${fmtMoney(unitPriceInr)}\n(${fmtCurrency(unitPriceInr / exchangeRate, currency)})`
      : fmtMoney(unitPriceInr);
    const totalDisplay = isForeign
      ? `${fmtMoney(quotedTotalInr)}\n(${fmtCurrency(quotedTotalInr / exchangeRate, currency)})`
      : fmtMoney(quotedTotalInr);

    return [
      `${idx + 1}`,
      `${inq.inquiry_code || `QT-${inq.id}`}\nRev ${inq.revision_no || 1}`,
      partText,
      inq.material_grade || '—',
      `${qty} Nos`,
      unitDisplay,
      totalDisplay,
      inq.status || 'Draft',
    ];
  });

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(
      doc,
      'CONSOLIDATED QUOTATION',
      `${inquiries.length} Quotes (${inquiries.map((q) => q.inquiry_code).join(', ')})`,
      new Date()
    );

    drawSectionTitle(doc, 'Customer Details');
    drawKeyValueGrid(doc, [
      ['Customer', customerName],
      ['Contact', first.customer?.contact_person || first.customer_name || '—'],
      ['Phone', first.customer?.mobile || first.mobile || '—'],
      ['Email', first.customer?.email || first.email || '—'],
      ['GSTIN', first.customer?.gst_number || first.gst_number || '—'],
      ['Merged Quotations', `${inquiries.length} Selected`],
    ]);

    drawSectionTitle(doc, 'Quoted Parts & Cost Summary');
    drawSimpleTable(
      doc,
      ['#', 'Quote No', 'Part Name / No', 'Material', 'Qty', 'Unit Price', 'Quoted Total', 'Status'],
      summaryRows,
      [22, 68, 125, 65, 45, 65, 70, 55]
    );

    drawSectionTitle(doc, 'Consolidated Commercial Summary');
    drawKeyValueGrid(doc, [
      ['Total Quotations', `${inquiries.length}`],
      ['Total Quantity', `${totalQty} Nos`],
      ['Grand Total (INR, Excl. GST)', fmtMoney(grandTotalInr)],
      ['Tax / GST', 'Extra as applicable (18% GST)'],
    ]);

    const notesList = inquiries
      .filter((q) => q.notes)
      .map((q) => `${q.inquiry_code}: ${q.notes}`);
    if (notesList.length > 0) {
      drawSectionTitle(doc, 'Notes & Terms');
      doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(notesList.join('\n'), 45, doc.y, { width: 505 });
    }

    drawFooter(doc);
  });

  const safeCust = String(customerName).replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'Customer';
  return { filename: `Merged-Quotation-${safeCust}.pdf`, buffer };
}

// ---------------------------------------------------------------------------
// 2. Stage 2-11: Manufacturing Job Card PDF (Production Document Layout)
// ---------------------------------------------------------------------------
async function generateRouteCardPdf(routeCardId) {
  const card = await routeCardService.getRouteCardById(routeCardId);
  const plain = card.get({ plain: true });
  const brand = getCompanyBranding();

  const buffer = await buildPdfBuffer((doc) => {
    const NAVY = '#1b365d';
    const BORDER = '#cbd5e1';
    const MUTED = '#64748b';
    const INK = '#0f172a';
    const ACCENT = '#b45309';

    const L = 34; // Left margin
    const W = 527; // Usable A4 width (595 - 2*34)
    const R = L + W;

    // -----------------------------------------------------------------------
    // 1. TOP BRANDING HEADER (LOGO + NAME) + RIGHT BORDERED DOCUMENT BOX
    // -----------------------------------------------------------------------
    let y = 26;

    const jcLogoPath = path.join(__dirname, '../assets/ultramode-logo.jpg');
    const hasJcLogo = fs.existsSync(jcLogoPath);
    if (hasJcLogo) {
      doc.image(jcLogoPath, L, y + 2, { fit: [58, 58], align: 'center', valign: 'center' });
    }

    // Company Identity aligned cleanly beside logo
    const brandX = hasJcLogo ? L + 68 : L;
    const brandW = hasJcLogo ? 297 : 365;
    const companyUpper = 'ULTRAMODE ENGINEERING';
    const companyFontSize = 14.5;
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(companyFontSize)
      .text(companyUpper, brandX, y + 6, { width: brandW, lineBreak: false, ellipsis: true });
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
      .text(`Factory/Office: ${brand.address}`, brandX, y + 25, { width: brandW, ellipsis: true })
      .text(`E-Mail: ${brand.email}  •  GSTIN: ${brand.gstin}`, brandX, y + 36, { width: brandW, ellipsis: true })
      .text(`Phone: ${brand.phone}  •  State: Maharashtra, Code: 27`, brandX, y + 47, { width: brandW, ellipsis: true });

    // Right Bordered Production Document Box
    const docDate = plain.created_at || plain.createdAt || new Date();
    const boxW = 148;
    const boxX = R - boxW;
    const boxH = 62;
    doc.rect(boxX, y + 2, boxW, boxH).lineWidth(1).strokeColor(NAVY).stroke();
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7)
      .text('PRODUCTION DOCUMENT', boxX + 8, y + 8, { width: boxW - 16, align: 'right', lineBreak: false });
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(13.5)
      .text('JOB CARD', boxX + 8, y + 19, { width: boxW - 16, align: 'right', lineBreak: false });
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5)
      .text(plain.route_card_no || '—', boxX + 8, y + 36, { width: boxW - 16, align: 'right', lineBreak: false });
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
      .text(`Date ${fmtDate(docDate)}`, boxX + 8, y + 49, { width: boxW - 16, align: 'right', lineBreak: false });

    y += 74;

    // -----------------------------------------------------------------------
    // 2. DARK NAVY WORK ORDER BANNER
    // -----------------------------------------------------------------------
    doc.rect(L, y, W, 20).fill(NAVY);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5)
      .text('CNC & VMC MANUFACTURING WORK ORDER', L + 10, y + 6, { width: 280, lineBreak: false });
    const poTag = plain.customer_po_no ? `PO: ${plain.customer_po_no}` : 'WITHOUT PO';
    const rmTag = plain.rm_heat_number ? `HEAT: ${plain.rm_heat_number}` : 'WITH MATERIAL';
    doc.fillColor('#e2e8f0').font('Helvetica-Bold').fontSize(7.5)
      .text(`${poTag}   •   ${rmTag}`, L + 290, y + 6.5, { width: W - 300, align: 'right', lineBreak: false });
    y += 20;

    // -----------------------------------------------------------------------
    // 3. CUSTOMER & JOB REFERENCE SPLIT BOX
    // -----------------------------------------------------------------------
    const custSplitX = L + Math.round(W * 0.62);
    const custH = 66;
    doc.rect(L, y, W, custH).lineWidth(0.75).strokeColor(BORDER).stroke();
    doc.moveTo(custSplitX, y).lineTo(custSplitX, y + custH).strokeColor(BORDER).stroke();

    // Left: Customer Info
    const customerName = plain.customer?.company_name || plain.customer_name || 'Walk-in / Direct Customer';
    const contactLine = [plain.customer?.contact_person, plain.customer?.mobile].filter(Boolean).join('  •  ') || '—';
    const addrLine = plain.customer?.address || '—';
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7)
      .text('CUSTOMER', L + 10, y + 8, { width: custSplitX - L - 20, lineBreak: false });
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(11.5)
      .text(customerName, L + 10, y + 19, { width: custSplitX - L - 20, lineBreak: false, ellipsis: true });
    doc.fillColor('#334155').font('Helvetica').fontSize(8)
      .text(contactLine, L + 10, y + 36, { width: custSplitX - L - 20, ellipsis: true })
      .text(addrLine, L + 10, y + 48, { width: custSplitX - L - 20, ellipsis: true });

    // Right: 3 Ruled Meta Rows (JOB NO., JOB DATE, DISPATCH)
    const rightW = R - custSplitX;
    const metaRows = [
      ['JOB NO.', plain.route_card_no || '—'],
      ['JOB DATE', fmtDate(docDate)],
      ['DISPATCH', plain.dispatched_at ? fmtDate(plain.dispatched_at) : (plain.due_date ? `Due ${fmtDate(plain.due_date)}` : '—')],
    ];
    metaRows.forEach(([lbl, val], idx) => {
      const ry = y + idx * 22;
      if (idx > 0) doc.moveTo(custSplitX, ry).lineTo(R, ry).strokeColor(BORDER).stroke();
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7.2)
        .text(lbl, custSplitX + 10, ry + 7, { width: 68, lineBreak: false });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.5)
        .text(String(val), custSplitX + 80, ry + 6.5, { width: rightW - 90, align: 'right', lineBreak: false, ellipsis: true });
    });
    y += custH;

    // -----------------------------------------------------------------------
    // 4. TWO-COLUMN SPECIFICATION GRID (JOB SPECIFICATION | MACHINING & QUALITY)
    // -----------------------------------------------------------------------
    const midX = L + Math.round(W / 2);
    doc.rect(L, y, W, 19).fill(NAVY);
    doc.moveTo(midX, y).lineTo(midX, y + 19).lineWidth(0.75).strokeColor('#475569').stroke();
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8)
      .text('JOB SPECIFICATION', L + 10, y + 5.5, { width: midX - L - 16, lineBreak: false })
      .text('MACHINING & QUALITY', midX + 10, y + 5.5, { width: R - midX - 16, lineBreak: false });
    y += 19;

    const cncMachineTxt = plain.cnc_required === false ? 'Skipped' : plain.cncMachine?.name || (plain.operationLogs || []).find((o) => o.stage === 'CNC_QC')?.machine_name || '—';
    const cncOpTxt = plain.cnc_required === false ? 'Skipped' : plain.cncOperator?.full_name || (plain.operationLogs || []).find((o) => o.stage === 'CNC_QC')?.operator_name || '—';
    const vmcMachineTxt = plain.vmc_required === false ? 'Skipped' : plain.vmcMachine?.name || (plain.operationLogs || []).find((o) => o.stage === 'VMC_QC')?.machine_name || '—';
    const vmcOpTxt = plain.vmc_required === false ? 'Skipped' : plain.vmcOperator?.full_name || (plain.operationLogs || []).find((o) => o.stage === 'VMC_QC')?.operator_name || '—';

    const leftSpecs = [
      ['Part Name', plain.part_name || '—'],
      ['Part No. / Drawing', `${plain.part_number || '—'}  /  ${plain.drawing_no || '—'}${plain.drawing_rev ? ` (${plain.drawing_rev})` : ''}`],
      ['Material Grade', plain.material_grade || plain.rmStock?.grade || '—'],
      ['RM Heat / Batch', `${plain.rm_heat_number || '—'}${plain.rm_batch_number ? ` / ${plain.rm_batch_number}` : ''}`],
      ['RM Issued / QC', `${plain.rm_issued_qty || 0}  •  QC: ${plain.rm_qc_status || 'PENDING'}`],
      ['Stage / Priority', `${plain.current_stage} (${plain.priority || 'Normal'})`],
    ];

    const rightSpecs = [
      ['CNC Machine', cncMachineTxt],
      ['CNC Operator / QC', `${cncOpTxt}  •  QC: ${plain.cnc_qc_status || 'PENDING'}`],
      ['VMC Machine', vmcMachineTxt],
      ['VMC Operator / QC', `${vmcOpTxt}  •  QC: ${plain.vmc_qc_status || 'PENDING'}`],
      ['Final QC / Cert', `${plain.final_qc_status || 'PENDING'}${plain.final_inspection_cert_no ? ` (${plain.final_inspection_cert_no})` : ''}`],
      ['Dispatch Operator', plain.dispatchOperator?.full_name || 'Unassigned'],
    ];

    const halfW = midX - L;
    const lblW = 96;
    const valW = halfW - lblW - 14;

    for (let i = 0; i < leftSpecs.length; i++) {
      const [lk, lv] = leftSpecs[i];
      const [rk, rv] = rightSpecs[i];
      doc.font('Helvetica-Bold').fontSize(8.2);
      const hL = doc.heightOfString(String(lv), { width: valW });
      const hR = doc.heightOfString(String(rv), { width: valW });
      const rowH = Math.max(21, Math.ceil(Math.max(hL, hR)) + 9);

      // Draw row outer border + column dividers
      doc.rect(L, y, W, rowH).lineWidth(0.6).strokeColor(BORDER).stroke();
      doc.moveTo(L + lblW, y).lineTo(L + lblW, y + rowH).strokeColor(BORDER).stroke();
      doc.moveTo(midX, y).lineTo(midX, y + rowH).strokeColor(BORDER).stroke();
      doc.moveTo(midX + lblW, y).lineTo(midX + lblW, y + rowH).strokeColor(BORDER).stroke();

      doc.fillColor(MUTED).font('Helvetica').fontSize(8)
        .text(lk, L + 8, y + 6, { width: lblW - 12 });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.2)
        .text(String(lv), L + lblW + 7, y + 6, { width: valW });

      doc.fillColor(MUTED).font('Helvetica').fontSize(8)
        .text(rk, midX + 8, y + 6, { width: lblW - 12 });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.2)
        .text(String(rv), midX + lblW + 7, y + 6, { width: valW });

      y += rowH;
    }

    // -----------------------------------------------------------------------
    // 5. PROCESS & QUANTITY SCHEDULE TABLE (Matching "AFTER CUTTING PROCESS")
    // -----------------------------------------------------------------------
    doc.rect(L, y, W, 19).fill(NAVY);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8)
      .text('PROCESS & QUANTITY SCHEDULE', L + 10, y + 5.5, { width: W - 20, lineBreak: false });
    y += 19;

    const pCols = [195, 92, 92, W - 379]; // Particular, Required/Out, Actual/Good, Remark/Status
    const pHeaders = ['PARTICULAR', 'REQ / OUT QTY', 'ACTUAL / IN QTY', 'REMARK / STATUS'];

    // Sub-header row
    doc.rect(L, y, W, 19).fill('#f8fafc').lineWidth(0.6).strokeColor(BORDER).stroke();
    let cx = L;
    pHeaders.forEach((h, idx) => {
      if (idx > 0) doc.moveTo(cx, y).lineTo(cx, y + 19).strokeColor(BORDER).stroke();
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7.2)
        .text(h, cx + 8, y + 6, { width: pCols[idx] - 16, align: idx === 1 || idx === 2 ? 'center' : 'left', lineBreak: false });
      cx += pCols[idx];
    });
    y += 19;

    // Build active Heat Treatment step summary
    const htSteps = (plain.heatTreatments || []).slice().sort((a, b) => a.step_order - b.step_order);
    const activeHt = htSteps.find((s) => s.status === 'IN_PROGRESS');
    const doneHtCount = htSteps.filter((s) => s.status === 'COMPLETED').length;
    const htRemark = !plain.heat_treatment_required
      ? 'Skipped'
      : activeHt
      ? `In Process: #${activeHt.step_order} ${activeHt.process_name} (${activeHt.qty || plain.good_qty} Pcs)`
      : `${plain.heat_treatment_status} • ${doneHtCount}/5 Steps • ${plain.heatTreatmentVendor?.vendor_name || plain.heat_treatment_department || plain.heat_treatment_mode}`;

    const rustRemark = !plain.rusting_required
      ? 'Skipped'
      : `${plain.rusting_type || 'Rusting'} (${plain.rusting_mode}) • ${plain.rusting_status}`;

    const coatRemark = !plain.coating_required
      ? 'Skipped'
      : `${plain.coating_type || 'Coating'} (${plain.coating_mode}) • ${plain.coating_status}${plain.coating_batch_no ? ` • Batch ${plain.coating_batch_no}` : ''}`;

    const markRemark = plain.marking_serial_from
      ? `${plain.marking_type || 'Marking'} • ${plain.marking_serial_from}..${plain.marking_serial_to}`
      : `${plain.marking_type || 'Laser Marking'} • ${plain.marking_status || 'PENDING'}`;

    const customStepStates = {};
    for (const log of plain.stageLogs || []) {
      if (log?.action === 'UPDATE_CUSTOM_STEP' && typeof log.notes === 'string') {
        const m = log.notes.match(/^\[CUSTOM_STEP:([^:]+):(PENDING|IN_PROGRESS|DONE|PASSED)\]/);
        if (m && !customStepStates[m[1]]) {
          customStepStates[m[1]] = m[2];
        }
      }
    }

    const flowSteps = Array.isArray(plain.process_flow?.steps)
      ? plain.process_flow.steps
      : Array.isArray(plain.inquiry?.process_flow?.steps)
        ? plain.inquiry.process_flow.steps
        : [];

    const processRows = [
      ['Job Qty. (Ordered / Good)', `${plain.quantity || 0}`, `${plain.good_qty || 0}`, `Rework: ${plain.rework_qty || 0}  •  Rejected: ${plain.rejected_qty || 0}`],
    ];

    if (flowSteps.length > 0) {
      const seenCore = new Set();
      flowSteps.forEach((step, idx) => {
        const st = String(step?.stage || '').toUpperCase();
        const label = step?.label || st;
        const isFirstCore = ['HEAT_TREATMENT', 'RUSTING', 'CNC_QC', 'VMC_QC', 'COATING', 'MARKING'].includes(st) && !seenCore.has(st);
        if (isFirstCore) {
          seenCore.add(st);
          if (st === 'HEAT_TREATMENT') {
            const htSubTxt = step?.sub_type ? ` • ${step.sub_type}` : '';
            processRows.push([`${idx + 1}. ${label}  [Y]`, `${plain.heat_treatment_out_qty || plain.quantity}`, `${plain.heat_treatment_in_qty || 0}`, `${htRemark}${htSubTxt}`]);
          } else if (st === 'RUSTING') {
            processRows.push([`${idx + 1}. ${label}  [Y]`, `${plain.rusting_out_qty || plain.quantity}`, `${plain.rusting_in_qty || 0}`, rustRemark]);
          } else if (st === 'CNC_QC') {
            processRows.push([`${idx + 1}. ${label}  [Y]`, `${plain.quantity || 0}`, `${plain.cnc_output_qty || 0}`, `${plain.cnc_status || 'PENDING'} • ${plain.cnc_run_time_mins || 0}m • QC: ${plain.cnc_qc_status || 'PENDING'}`]);
          } else if (st === 'VMC_QC') {
            processRows.push([`${idx + 1}. ${label}  [Y]`, `${plain.cnc_output_qty || plain.good_qty || 0}`, `${plain.vmc_output_qty || 0}`, `${plain.vmc_status || 'PENDING'} • ${plain.vmc_run_time_mins || 0}m • QC: ${plain.vmc_qc_status || 'PENDING'}`]);
          } else if (st === 'COATING') {
            processRows.push([`${idx + 1}. ${label}  [Y]`, `${plain.coating_out_qty || plain.good_qty}`, `${plain.coating_in_qty || plain.coating_completed_qty || 0}`, coatRemark]);
          } else if (st === 'MARKING') {
            processRows.push([`${idx + 1}. ${label}  [Y]`, `${plain.good_qty || 0}`, `${plain.marking_completed_qty || 0}`, markRemark]);
          }
        } else {
          const state = customStepStates[step.uid] || 'PENDING';
          const modeLabel = step?.mode === 'VENDOR' ? 'Outsourced (Vendor)' : (step?.department || 'In-House');
          const subLabel = step?.sub_type ? ` • ${step.sub_type}` : '';
          processRows.push([
            `${idx + 1}. ${label}  [Y]`,
            `${plain.good_qty || plain.quantity || 0}`,
            state === 'PASSED' ? `${plain.good_qty || 0}` : '0',
            `${modeLabel}${subLabel} • ${state}`,
          ]);
        }
      });
    } else {
      processRows.push(
        [`Heat Treatment  [${plain.heat_treatment_required ? 'Y' : 'N'}]`, plain.heat_treatment_required ? `${plain.heat_treatment_out_qty || plain.quantity}` : '0', plain.heat_treatment_required ? `${plain.heat_treatment_in_qty || 0}` : '—', htRemark],
        [`Rusting Process  [${plain.rusting_required ? 'Y' : 'N'}]`, plain.rusting_required ? `${plain.rusting_out_qty || plain.quantity}` : '0', plain.rusting_required ? `${plain.rusting_in_qty || 0}` : '—', rustRemark],
        [`CNC Machining + QC  [${plain.cnc_required === false ? 'N' : 'Y'}]`, plain.cnc_required === false ? '0' : `${plain.quantity || 0}`, plain.cnc_required === false ? '—' : `${plain.cnc_output_qty || 0}`, plain.cnc_required === false ? 'Skipped' : `${plain.cnc_status || 'PENDING'} • ${plain.cnc_run_time_mins || 0}m • QC: ${plain.cnc_qc_status || 'PENDING'}`],
        [`VMC Machining + QC  [${plain.vmc_required === false ? 'N' : 'Y'}]`, plain.vmc_required === false ? '0' : `${plain.cnc_output_qty || plain.good_qty || 0}`, plain.vmc_required === false ? '—' : `${plain.vmc_output_qty || 0}`, plain.vmc_required === false ? 'Skipped' : `${plain.vmc_status || 'PENDING'} • ${plain.vmc_run_time_mins || 0}m • QC: ${plain.vmc_qc_status || 'PENDING'}`],
        [`Surface Coating  [${plain.coating_required ? 'Y' : 'N'}]`, plain.coating_required ? `${plain.coating_out_qty || plain.good_qty}` : '0', plain.coating_required ? `${plain.coating_in_qty || plain.coating_completed_qty || 0}` : '—', coatRemark],
        ['Part Marking & Traceability', `${plain.good_qty || 0}`, `${plain.marking_completed_qty || 0}`, markRemark],
      );
    }

    processRows.forEach((row) => {
      doc.font('Helvetica').fontSize(8);
      const remH = doc.heightOfString(String(row[3]), { width: pCols[3] - 14 });
      const rowH = Math.max(22, Math.ceil(remH) + 10);

      doc.rect(L, y, W, rowH).lineWidth(0.6).strokeColor(BORDER).stroke();
      cx = L;
      row.forEach((cell, idx) => {
        if (idx > 0) doc.moveTo(cx, y).lineTo(cx, y + rowH).strokeColor(BORDER).stroke();
        doc
          .fillColor(idx === 3 ? '#334155' : INK)
          .font(idx === 3 ? 'Helvetica' : 'Helvetica-Bold')
          .fontSize(idx === 3 ? 7.8 : 8.2)
          .text(String(cell), cx + 8, y + 6.5, {
            width: pCols[idx] - 16,
            align: idx === 1 || idx === 2 ? 'center' : 'left',
          });
        cx += pCols[idx];
      });
      y += rowH;
    });

    // -----------------------------------------------------------------------
    // 6. THREE-COLUMN SIGN-OFF STRIP
    // -----------------------------------------------------------------------
    const signH = 56;
    doc.rect(L, y, W, signH).lineWidth(0.6).strokeColor(BORDER).stroke();
    const col3 = W / 3;
    const latestQcInspector = (plain.qcLogs || [])[0]?.inspector_name || '';
    const signCols = [
      { name: plain.stageLogs?.[plain.stageLogs.length - 1]?.performed_by_name || 'Production Planner', label: 'JOB CARD PREPARED' },
      { name: plain.final_signoff_name || latestQcInspector || '', label: 'INSPECTED BY' },
      { name: 'System Administrator', label: 'APPROVED BY' },
    ];
    signCols.forEach((s, idx) => {
      const sx = L + idx * col3;
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.5)
        .text(s.name, sx + 10, y + 14, { width: col3 - 20, align: 'center', lineBreak: false, ellipsis: true });
      doc.moveTo(sx + 18, y + 32).lineTo(sx + col3 - 18, y + 32).lineWidth(0.75).strokeColor('#94a3b8').stroke();
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7.2)
        .text(s.label, sx + 10, y + 37, { width: col3 - 20, align: 'center', lineBreak: false });
    });
    y += signH;

    // -----------------------------------------------------------------------
    // 7. REFERENCES FOR BILLING (2x2 BORDERED BOX)
    // -----------------------------------------------------------------------
    doc.rect(L, y, W, 19).fill(NAVY);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8)
      .text('REFERENCES FOR BILLING', L + 10, y + 5.5, { width: W - 20, lineBreak: false });
    y += 19;

    const billRows = [
      [
        { lbl: 'DELIVERY CHALLAN / GATE PASS', val: plain.challan_no || plain.gate_pass_no ? `${plain.challan_no || '—'}  /  ${plain.gate_pass_no || '—'}` : '—' },
        { lbl: 'OUR GST INVOICE NO.', val: plain.invoice_no || 'N/A' },
      ],
      [
        { lbl: 'CUSTOMER PO NO.', val: plain.customer_po_no || 'Without PO' },
        { lbl: 'DISPATCH / BILLING DATE', val: plain.dispatched_at ? fmtDate(plain.dispatched_at) : '—' },
      ],
    ];

    billRows.forEach(([leftCell, rightCell]) => {
      const bh = 36;
      doc.rect(L, y, W, bh).lineWidth(0.6).strokeColor(BORDER).stroke();
      doc.moveTo(midX, y).lineTo(midX, y + bh).strokeColor(BORDER).stroke();

      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7)
        .text(leftCell.lbl, L + 10, y + 7, { width: halfW - 20, lineBreak: false });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.8)
        .text(leftCell.val, L + 10, y + 19, { width: halfW - 20, lineBreak: false, ellipsis: true });

      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7)
        .text(rightCell.lbl, midX + 10, y + 7, { width: halfW - 20, lineBreak: false });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.8)
        .text(rightCell.val, midX + 10, y + 19, { width: halfW - 20, lineBreak: false, ellipsis: true });

      y += bh;
    });

    // Clean Footer Note
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
      .text(
        `Please verify this job card and give approval before machining. This is a computer-generated document of ${brand.name.replace(/\.+$/, '')}.`,
        L,
        Math.min(y + 12, 800),
        { width: W, align: 'center' }
      );
  });

  return { filename: `JobCard-${plain.route_card_no}.pdf`, buffer };
}

// ---------------------------------------------------------------------------
// 3. Stage 3 / 4 / 7: In-House / Outsourced Job-Work Challan PDF (Heat Treatment, Rusting, Coating)
// ---------------------------------------------------------------------------
async function generateJobWorkChallanPdf(routeCardId, type = 'heat_treatment') {
  const card = await routeCardService.getRouteCardById(routeCardId);
  const plain = card.get({ plain: true });
  const brand = getCompanyBranding();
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
  const outQty = Number(
    isCoating
      ? plain.coating_out_qty || plain.good_qty || plain.quantity || 0
      : isRusting
      ? plain.rusting_out_qty || plain.good_qty || plain.quantity || 0
      : plain.heat_treatment_out_qty || plain.good_qty || plain.quantity || 0
  );
  const inQty = Number(
    isCoating
      ? plain.coating_in_qty || plain.coating_completed_qty || 0
      : isRusting
      ? plain.rusting_in_qty || 0
      : plain.heat_treatment_in_qty || 0
  );
  const pendingQty = Math.max(0, outQty - inQty);

  const gstStateName = (gstin, stateFallback) => {
    const code = String(gstin || '').trim().slice(0, 2);
    if (code === '27') return 'Maharashtra, Code : 27';
    if (stateFallback && code) return `${stateFallback}, Code : ${code}`;
    if (code) return `Code : ${code}`;
    return stateFallback ? `${stateFallback}` : 'Maharashtra, Code : 27';
  };

  const partyName = vendor?.vendor_name || dept || (mode === 'IN_HOUSE' ? 'In-House Department' : 'Outsourced Vendor');
  const partyAddr = [vendor?.address, vendor?.city, vendor?.state].filter(Boolean).join(', ')
    || (mode === 'IN_HOUSE' ? 'In-House Shop Floor' : '—');
  const partyGstin = vendor?.gst_number || '—';
  const partyState = gstStateName(partyGstin, vendor?.state);
  const sellerState = gstStateName(brand.gstin, 'Maharashtra');

  const processLabel = isCoating
    ? plain.coating_type || 'Surface Coating'
    : isRusting
    ? plain.rusting_type || 'Rusting'
    : 'Heat Treatment';

  const htSteps = (plain.heatTreatments || [])
    .filter((s) => s.enabled)
    .map((s) => `${s.process_name}${s.temperature_c ? ` (${s.temperature_c}°C)` : ''}`)
    .join(', ');

  const natureText = isCoating
    ? [plain.coating_type || 'Surface Coating', plain.coating_batch_no ? `Batch: ${plain.coating_batch_no}` : '', plain.coating_out_remarks || ''].filter(Boolean).join(' • ')
    : isRusting
    ? [plain.rusting_type || 'Rusting / Anti-Rust', plain.rusting_out_remarks || ''].filter(Boolean).join(' • ')
    : [htSteps || 'Heat Treatment', `Sent: ${outQty} Nos | Recd: ${inQty} Nos | Bal: ${pendingQty} Nos`].filter(Boolean).join('\n');

  const issueDateStr = fmtDate(sentAt || new Date());
  const issueDateTimeStr = sentAt ? fmtDateTime(sentAt) : issueDateStr;
  const hsnCode = plain.hsn_code || '8483';
  const qtyVal = `${outQty.toFixed(2)} NOS`;

  const buffer = await buildPdfBuffer((doc) => {
    const L = 32;
    const R = 563;
    const W = R - L; // 531
    let y = 26;

    // Centered Title
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(12)
      .text('MATERIAL OUT', L, y, { width: W, align: 'center' });
    y += 18;

    const midX = L + 265;
    const rightW = R - midX; // 266
    const rHalf = midX + Math.round(rightW / 2);

    const sellerH = 84;
    const dispatchToH = 92;
    const partyH = 92;
    const topTotalH = sellerH + dispatchToH + partyH; // 268

    // Outer Header Box & Vertical Divider
    doc.rect(L, y, W, topTotalH).lineWidth(0.75).strokeColor('#334155').stroke();
    doc.moveTo(midX, y).lineTo(midX, y + topTotalH).stroke();

    // Left Box 1: Sender (Ultra Mode Engineering)
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(8.8)
      .text(String(brand.name || 'ULTRA MODE ENGINEERING').toUpperCase(), L + 6, y + 5, { width: 253 });
    doc.font('Helvetica').fontSize(7.8)
      .text(brand.address || '', L + 6, y + 18, { width: 253 })
      .text(`GSTIN/UIN: ${brand.gstin || '—'}`, L + 6, y + 44, { width: 253 })
      .text(`State Name : ${sellerState}`, L + 6, y + 55, { width: 253 })
      .text(`E-Mail : ${brand.email || '—'}`, L + 6, y + 66, { width: 253 });

    // Left Box 2: Dispatch To
    const yDisp = y + sellerH;
    doc.moveTo(L, yDisp).lineTo(midX, yDisp).stroke();
    doc.font('Helvetica').fontSize(7.4).fillColor('#334155')
      .text('Dispatch To', L + 6, yDisp + 4, { width: 253 });
    doc.font('Helvetica-Bold').fontSize(8.6).fillColor('#000000')
      .text(partyName, L + 6, yDisp + 15, { width: 253 });
    doc.font('Helvetica').fontSize(7.8)
      .text(partyAddr, L + 6, yDisp + 27, { width: 253, height: 34, ellipsis: true })
      .text(`GSTIN/UIN   :  ${partyGstin}`, L + 6, yDisp + 64, { width: 253 })
      .text(`State Name  :  ${partyState}`, L + 6, yDisp + 75, { width: 253 });

    // Left Box 3: Party
    const yParty = yDisp + dispatchToH;
    doc.moveTo(L, yParty).lineTo(midX, yParty).stroke();
    doc.font('Helvetica').fontSize(7.4).fillColor('#334155')
      .text('Party', L + 6, yParty + 4, { width: 253 });
    doc.font('Helvetica-Bold').fontSize(8.6).fillColor('#000000')
      .text(partyName, L + 6, yParty + 15, { width: 253 });
    doc.font('Helvetica').fontSize(7.8)
      .text(partyAddr, L + 6, yParty + 27, { width: 253, height: 34, ellipsis: true })
      .text(`GSTIN/UIN   :  ${partyGstin}`, L + 6, yParty + 64, { width: 253 })
      .text(`State Name  :  ${partyState}`, L + 6, yParty + 75, { width: 253 });

    // Right Column: 7 Ruled Meta Rows + Nature of Processing
    const metaGrid = [
      ['Challan No.', challanNo, 'Dated', issueDateStr],
      ['Process Mode', mode === 'IN_HOUSE' ? 'IN-HOUSE' : 'OUTSOURCED', 'Mode/Terms of Payment', '—'],
      ['Reference No. & Date.', `${plain.route_card_no} dt. ${issueDateStr}`, 'Other References', plain.rm_heat_number ? `Heat: ${plain.rm_heat_number}` : '—'],
      ["Buyer's Order No.", plain.customer_po_no || plain.route_card_no || '—', 'Dated', fmtDate(plain.customer_po_date || sentAt || plain.created_at)],
      ['Dispatch Doc No.', challanNo, 'Return Status', receivedAt ? `Recd ${inQty} (${fmtDate(receivedAt)})` : 'Pending Return'],
      ['Dispatched through', mode === 'IN_HOUSE' ? 'Internal Bay' : 'Outsourced Dispatch', 'Destination', vendor?.city || 'Pune'],
      ['Date & Time of Issue', issueDateTimeStr, 'Motor Vehicle No.', '—'],
    ];

    const metaRowH = 26;
    metaGrid.forEach(([l1, v1, l2, v2], idx) => {
      const ry = y + idx * metaRowH;
      if (idx > 0) doc.moveTo(midX, ry).lineTo(R, ry).stroke();
      doc.moveTo(rHalf, ry).lineTo(rHalf, ry + metaRowH).stroke();

      doc.font('Helvetica').fontSize(7).fillColor('#334155')
        .text(l1, midX + 5, ry + 3, { width: 124, lineBreak: false })
        .text(l2, rHalf + 5, ry + 3, { width: 124, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#000000')
        .text(String(v1), midX + 5, ry + 13, { width: 124, height: 11, ellipsis: true })
        .text(String(v2), rHalf + 5, ry + 13, { width: 124, height: 11, ellipsis: true });
    });

    const yNat = y + metaGrid.length * metaRowH; // y + 182
    doc.moveTo(midX, yNat).lineTo(R, yNat).stroke();
    doc.font('Helvetica').fontSize(7.2).fillColor('#334155')
      .text('Nature of Processing', midX + 5, yNat + 4, { width: rightW - 10 });
    doc.font('Helvetica').fontSize(7.8).fillColor('#000000')
      .text(natureText, midX + 5, yNat + 16, { width: rightW - 10, height: topTotalH - (yNat - y) - 20 });

    y += topTotalH;

    // Items Table: Sl No. | Description of Goods | HSN/SAC | Part No. | Process | Quantity
    const cols = [26, 225, 58, 66, 76, 80]; // sum = 531
    const colX = cols.reduce((acc, w, i) => [...acc, (i === 0 ? L : acc[i - 1] + cols[i - 1])], []);
    const tblHeaderH = 24;
    const tblBodyH = 155;
    const tblTotalH = 20;

    doc.rect(L, y, W, tblHeaderH).stroke();
    for (let i = 1; i < colX.length; i++) doc.moveTo(colX[i], y).lineTo(colX[i], y + tblHeaderH).stroke();

    doc.font('Helvetica').fontSize(7.6).fillColor('#000000');
    doc.text('Sl\nNo.', colX[0] + 2, y + 3, { width: cols[0] - 4, align: 'center' });
    doc.text('Description of Goods', colX[1] + 4, y + 7, { width: cols[1] - 8, align: 'center' });
    doc.text('HSN/SAC', colX[2] + 4, y + 7, { width: cols[2] - 8, align: 'center' });
    doc.text('Part No.', colX[3] + 4, y + 7, { width: cols[3] - 8, align: 'center' });
    doc.text('Process', colX[4] + 4, y + 7, { width: cols[4] - 8, align: 'center' });
    doc.text('Quantity', colX[5] + 4, y + 7, { width: cols[5] - 8, align: 'center' });

    y += tblHeaderH;

    // Item Body Box
    doc.rect(L, y, W, tblBodyH).stroke();
    for (let i = 1; i < colX.length; i++) doc.moveTo(colX[i], y).lineTo(colX[i], y + tblBodyH).stroke();

    doc.font('Helvetica').fontSize(8.5).fillColor('#000000')
      .text('1', colX[0] + 4, y + 8, { width: cols[0] - 8, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(8.8)
      .text(plain.part_name || '—', colX[1] + 6, y + 8, { width: cols[1] - 12 });
    const subLines = [
      plain.part_name ? `Component of: ${plain.part_name}` : '',
      plain.material_grade ? `Material Grade: ${plain.material_grade}` : '',
      plain.rm_heat_number ? `Heat No: ${plain.rm_heat_number}` : '',
      plain.drawing_no ? `Drg No: ${plain.drawing_no}` : '',
    ].filter(Boolean).join('\n');
    if (subLines) {
      doc.font('Helvetica-Oblique').fontSize(7.6).fillColor('#334155')
        .text(subLines, colX[1] + 12, y + 21, { width: cols[1] - 18 });
    }
    doc.font('Helvetica').fontSize(8.2).fillColor('#000000')
      .text(hsnCode, colX[2] + 4, y + 8, { width: cols[2] - 8, align: 'center' })
      .text(plain.part_number || '', colX[3] + 4, y + 8, { width: cols[3] - 8, align: 'center' })
      .text(processLabel, colX[4] + 4, y + 8, { width: cols[4] - 8, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(8.6)
      .text(qtyVal, colX[5] + 4, y + 8, { width: cols[5] - 8, align: 'right' });

    y += tblBodyH;

    // Total Row
    doc.rect(L, y, W, tblTotalH).stroke();
    for (let i = 1; i < colX.length; i++) doc.moveTo(colX[i], y).lineTo(colX[i], y + tblTotalH).stroke();
    doc.font('Helvetica').fontSize(8.2)
      .text('Total', colX[1] + 4, y + 6, { width: cols[1] - 10, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(8.6)
      .text(qtyVal, colX[5] + 4, y + 6, { width: cols[5] - 8, align: 'right' });

    y += tblTotalH;

    // E. & O.E + HSN/SAC Taxable Value Strip
    doc.rect(L, y, W, 14).stroke();
    doc.font('Helvetica-Oblique').fontSize(7.5).text('E. & O.E', L, y + 3, { width: W - 6, align: 'right' });
    y += 14;

    const taxSplitX = R - 80;
    doc.rect(L, y, W, 22).stroke();
    doc.moveTo(taxSplitX, y).lineTo(taxSplitX, y + 22).stroke();
    doc.font('Helvetica').fontSize(7.6)
      .text('HSN/SAC', L, y + 7, { width: taxSplitX - L, align: 'center' })
      .text('Taxable\nValue', taxSplitX + 4, y + 2, { width: 72, align: 'center' });
    y += 22;

    doc.rect(L, y, W, 16).stroke();
    doc.moveTo(taxSplitX, y).lineTo(taxSplitX, y + 16).stroke();
    doc.font('Helvetica').fontSize(7.8)
      .text(hsnCode, L + 6, y + 4, { width: 120 })
      .text(outQty.toFixed(2), taxSplitX + 4, y + 4, { width: 70, align: 'right' });
    y += 16;

    doc.rect(L, y, W, 16).stroke();
    doc.moveTo(taxSplitX, y).lineTo(taxSplitX, y + 16).stroke();
    doc.font('Helvetica-Bold').fontSize(8)
      .text('Total', L, y + 4, { width: taxSplitX - L - 6, align: 'right' })
      .text(outQty.toFixed(2), taxSplitX + 4, y + 4, { width: 70, align: 'right' });
    y += 16;

    // Tax Amount (in words) : NIL + Signatory Box
    const bottomH = 110;
    doc.rect(L, y, W, bottomH).stroke();
    doc.font('Helvetica').fontSize(8).text('Tax Amount (in words)  :  ', L + 6, y + 6, { continued: true });
    doc.font('Helvetica-Bold').text('NIL');

    const signBoxW = 240;
    const signBoxH = 50;
    const signX = R - signBoxW;
    const signY = y + bottomH - signBoxH;
    doc.rect(signX, signY, signBoxW, signBoxH).stroke();
    doc.font('Helvetica-Bold').fontSize(8.2)
      .text(`for ${String(brand.name || 'ULTRA MODE ENGINEERING').toUpperCase()}`, signX + 6, signY + 5, { width: signBoxW - 12, align: 'right' });
    doc.font('Helvetica').fontSize(8)
      .text('Authorised Signatory', signX + 6, signY + 35, { width: signBoxW - 12, align: 'right' });

    y += bottomH + 6;
    doc.font('Helvetica').fontSize(7.5).fillColor('#334155')
      .text('This is a Computer Generated Document', L, y, { width: W, align: 'center' });
  });

  return { filename: `Material-Out-${challanNo}.pdf`, buffer };
}

// ---------------------------------------------------------------------------
// 4. Stage 8: Final Inspection & QC Traceability Certificate PDF
// ---------------------------------------------------------------------------
async function generateQcCertificatePdf(routeCardId) {
  const [trace, card] = await Promise.all([
    routeCardService.getTraceability(routeCardId),
    routeCardService.getRouteCardById(routeCardId),
  ]);
  const plain = card.get ? card.get({ plain: true }) : card;

  const fmtRunMins = (mins, startedAt, endedAt) => {
    if (startedAt && endedAt) {
      const sec = Math.max(0, Math.floor((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000));
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      return `${h}h ${m}m ${s}s`;
    }
    const mVal = Number(mins || 0);
    if (!mVal) return '0m';
    const h = Math.floor(mVal / 60);
    const m = Math.round(mVal % 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(
      doc,
      'FINAL INSPECTION CERT',
      trace.final_inspection.certificate_no || `FIC-${trace.route_card_no}`,
      trace.final_inspection.signed_off_at || new Date()
    );

    drawSectionTitle(doc, 'Customer, Order & Batch Traceability');
    drawKeyValueGrid(doc, [
      ['Customer', trace.customer_order.customer_name],
      ['Customer PO No', trace.customer_order.customer_po_no || '—'],
      ['Job Card No', trace.route_card_no],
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

    drawSectionTitle(doc, 'CNC / VMC Machining & Run Time Summary');
    const opLogs = (plain.operationLogs || []).map((op) => [
      op.stage === 'CNC_QC' ? 'CNC' : op.stage === 'VMC_QC' ? 'VMC' : op.stage,
      op.machine_name || '—',
      op.operator_name || '—',
      op.program_no || '—',
      fmtRunMins(op.run_time_mins, op.started_at, op.ended_at),
      `${op.input_qty ?? plain.quantity} -> ${op.output_qty ?? 0}`,
      op.status || '—',
    ]);
    if (!opLogs.length) {
      if (plain.cnc_required !== false) {
        opLogs.push([
          'CNC',
          plain.cncMachine?.name || '—',
          plain.cncOperator?.full_name || '—',
          plain.cnc_program_no || '—',
          fmtRunMins(plain.cnc_run_time_mins, plain.cnc_started_at, plain.cnc_completed_at),
          `${plain.quantity || 0} -> ${plain.cnc_output_qty || 0}`,
          plain.cnc_status || 'PENDING',
        ]);
      }
      if (plain.vmc_required !== false) {
        opLogs.push([
          'VMC',
          plain.vmcMachine?.name || '—',
          plain.vmcOperator?.full_name || '—',
          plain.vmc_program_no || '—',
          fmtRunMins(plain.vmc_run_time_mins, plain.vmc_started_at, plain.vmc_completed_at),
          `${plain.cnc_output_qty || plain.quantity || 0} -> ${plain.vmc_output_qty || 0}`,
          plain.vmc_status || 'PENDING',
        ]);
      }
    }
    drawSimpleTable(
      doc,
      ['Process', 'Machine', 'Operator', 'Program', 'Run Time', 'Qty (In->Out)', 'Status'],
      opLogs.length ? opLogs : [['Machining', '—', '—', '—', '0m', '—', 'SKIPPED']],
      [55, 95, 85, 65, 70, 75, 70]
    );

    drawSectionTitle(doc, 'Heat Treatment Selected Processes');
    if (plain.heat_treatment_required === false) {
      drawKeyValueGrid(doc, [['Heat Treatment', 'Not Required / Skipped']]);
    } else {
      drawKeyValueGrid(doc, [
        ['Mode / Party', `${plain.heat_treatment_mode || 'IN_HOUSE'} — ${plain.heatTreatmentVendor?.vendor_name || plain.heat_treatment_department || 'In-House'}`],
        ['Challan / Cert No', `${plain.heat_treatment_challan_no || '—'} / ${plain.heat_treatment_cert_no || '—'}`],
        ['Sent OUT / Recv IN', `${plain.heat_treatment_out_qty || 0} Nos / ${plain.heat_treatment_in_qty || 0} Nos`],
        ['HT Status', plain.heat_treatment_status || 'PENDING'],
      ]);
      const htRows = (plain.heatTreatments || [])
        .filter((s) => s.enabled !== false)
        .sort((a, b) => a.step_order - b.step_order)
        .map((s) => [
          `#${s.step_order}`,
          s.process_name,
          s.temperature_c ? `${s.temperature_c} °C` : '—',
          s.target_hardness || s.actual_hardness ? `${s.target_hardness || '—'} / ${s.actual_hardness || '—'}` : '—',
          `${s.qty ?? plain.good_qty ?? 0} Nos`,
          s.status || 'PENDING',
        ]);
      if (htRows.length) {
        drawSimpleTable(
          doc,
          ['Step', 'Selected Process', 'Temp (°C)', 'Hardness (Tgt/Act)', 'Qty', 'Status'],
          htRows,
          [40, 145, 75, 115, 65, 75]
        );
      }
    }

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
      ['Admin / QC Sign-Off', trace.final_inspection.signed_off_by || 'Pending'],
      ['Sign-Off Timestamp', fmtDate(trace.final_inspection.signed_off_at)],
    ]);

    drawFooter(doc, 'Certified conforming to customer drawing & dimensional tolerances.');
  });

  return { filename: `QC-Certificate-${trace.route_card_no}.pdf`, buffer };
}

// ---------------------------------------------------------------------------
// 5. Stage 10: Delivery Note / Packing List & Gate Pass PDF (Tally Format)
// ---------------------------------------------------------------------------
async function generateDispatchPackPdf(routeCardId) {
  const card = await routeCardService.getRouteCardById(routeCardId);
  const plain = card.get({ plain: true });
  const brand = getCompanyBranding();

  const gstStateName = (gstin) => {
    const code = String(gstin || '').trim().slice(0, 2);
    if (code === '27') return 'Maharashtra, Code : 27';
    if (code) return `Code : ${code}`;
    return 'Maharashtra, Code : 27';
  };

  const custName = plain.customer?.company_name || plain.customer_name || '—';
  const custAddr = plain.customer?.address || '—';
  const custGstin = plain.customer?.gst_number || '—';
  const custState = gstStateName(custGstin);
  const sellerState = gstStateName(brand.gstin);

  const deliveryNo = plain.challan_no || `DC-${plain.route_card_no}`;
  const deliveryDate = fmtDate(plain.dispatched_at || new Date());
  const qtyVal = `${Number(plain.good_qty || plain.quantity || 0).toFixed(2)} NOS`;

  const buffer = await buildPdfBuffer((doc) => {
    const L = 32;
    const R = 563;
    const W = R - L; // 531
    let y = 26;

    // Centered Document Title
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(12)
      .text('DELIVERY NOTE', L, y, { width: W, align: 'center' });
    y += 18;

    // Top Split Header: Left (Seller + Consignee + Buyer) | Right (Delivery Note Meta)
    const midX = L + 265;
    const rightW = R - midX; // 266
    const rHalf = midX + Math.round(rightW / 2);

    const sellerH = 84;
    const consigneeH = 92;
    const buyerH = 92;
    const topTotalH = sellerH + consigneeH + buyerH; // 268

    // Outer border & vertical divider
    doc.rect(L, y, W, topTotalH).lineWidth(0.75).strokeColor('#334155').stroke();
    doc.moveTo(midX, y).lineTo(midX, y + topTotalH).stroke();

    // Left Column: 1. Seller Box
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(8.8)
      .text(String(brand.name || 'ULTRA MODE ENGINEERING').toUpperCase(), L + 6, y + 5, { width: 253 });
    doc.font('Helvetica').fontSize(7.8)
      .text(brand.address || '', L + 6, y + 18, { width: 253 })
      .text(`GSTIN/UIN: ${brand.gstin || '—'}`, L + 6, y + 44, { width: 253 })
      .text(`State Name : ${sellerState}`, L + 6, y + 55, { width: 253 })
      .text(`E-Mail : ${brand.email || '—'}`, L + 6, y + 66, { width: 253 });

    // Divider below Seller
    const yCons = y + sellerH;
    doc.moveTo(L, yCons).lineTo(midX, yCons).stroke();

    // Left Column: 2. Consignee (Ship to)
    doc.font('Helvetica').fontSize(7.4).fillColor('#334155')
      .text('Consignee (Ship to)', L + 6, yCons + 4, { width: 253 });
    doc.font('Helvetica-Bold').fontSize(8.6).fillColor('#000000')
      .text(custName, L + 6, yCons + 15, { width: 253 });
    doc.font('Helvetica').fontSize(7.8)
      .text(custAddr, L + 6, yCons + 27, { width: 253, height: 34, ellipsis: true })
      .text(`GSTIN/UIN   :  ${custGstin}`, L + 6, yCons + 64, { width: 253 })
      .text(`State Name  :  ${custState}`, L + 6, yCons + 75, { width: 253 });

    // Divider below Consignee
    const yBuy = yCons + consigneeH;
    doc.moveTo(L, yBuy).lineTo(midX, yBuy).stroke();

    // Left Column: 3. Buyer (Bill to)
    doc.font('Helvetica').fontSize(7.4).fillColor('#334155')
      .text('Buyer (Bill to)', L + 6, yBuy + 4, { width: 253 });
    doc.font('Helvetica-Bold').fontSize(8.6).fillColor('#000000')
      .text(custName, L + 6, yBuy + 15, { width: 253 });
    doc.font('Helvetica').fontSize(7.8)
      .text(custAddr, L + 6, yBuy + 27, { width: 253, height: 34, ellipsis: true })
      .text(`GSTIN/UIN   :  ${custGstin}`, L + 6, yBuy + 64, { width: 253 })
      .text(`State Name  :  ${custState}`, L + 6, yBuy + 75, { width: 253 });

    // Right Column: 6 Ruled Meta Rows + Terms of Delivery
    const metaGrid = [
      ['Delivery Note No.', deliveryNo, 'Dated', deliveryDate],
      ['Job Card No.', plain.route_card_no || '—', 'Mode/Terms of Payment', '—'],
      ['Reference No. & Date.', plain.quote_no || '—', 'Other References', plain.rm_heat_number ? `Heat: ${plain.rm_heat_number}` : '—'],
      ["Buyer's Order No.", plain.customer_po_no || '—', 'Dated', plain.customer_po_date ? fmtDate(plain.customer_po_date) : '—'],
      ['Dispatch Doc No.', plain.gate_pass_no || plain.packing_list_no || '—', 'Invoice No.', plain.invoice_no || '—'],
      ['Dispatched through', [plain.transporter_name, plain.vehicle_no].filter(Boolean).join(' / ') || '—', 'Destination', '—'],
    ];

    const metaRowH = 28;
    metaGrid.forEach(([l1, v1, l2, v2], idx) => {
      const ry = y + idx * metaRowH;
      if (idx > 0) doc.moveTo(midX, ry).lineTo(R, ry).stroke();
      doc.moveTo(rHalf, ry).lineTo(rHalf, ry + metaRowH).stroke();

      doc.font('Helvetica').fontSize(7.2).fillColor('#334155')
        .text(l1, midX + 5, ry + 3, { width: 124, lineBreak: false })
        .text(l2, rHalf + 5, ry + 3, { width: 124, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#000000')
        .text(String(v1), midX + 5, ry + 14, { width: 124, lineBreak: false, ellipsis: true })
        .text(String(v2), rHalf + 5, ry + 14, { width: 124, lineBreak: false, ellipsis: true });
    });

    const yTerms = y + metaGrid.length * metaRowH;
    doc.moveTo(midX, yTerms).lineTo(R, yTerms).stroke();
    doc.font('Helvetica').fontSize(7.4).fillColor('#334155')
      .text('Terms of Delivery', midX + 5, yTerms + 4, { width: rightW - 10 });
    const termsText = [
      plain.marking_serial_from ? `Serials: ${plain.marking_serial_from} to ${plain.marking_serial_to}` : '',
      plain.final_inspection_cert_no ? `Final QC Cert: ${plain.final_inspection_cert_no}` : '',
    ].filter(Boolean).join(' | ');
    if (termsText) {
      doc.font('Helvetica').fontSize(7.8).fillColor('#000000')
        .text(termsText, midX + 5, yTerms + 16, { width: rightW - 10 });
    }

    y += topTotalH;

    // Goods Table (Sl No. | Description of Goods | HSN/SAC | Part No. | Quantity)
    const cols = [28, 273, 72, 78, 80]; // sum = 531
    const colX = [L];
    for (let i = 0; i < cols.length - 1; i++) colX.push(colX[i] + cols[i]);

    const tblHeadH = 22;
    const tblBodyH = 195;
    const tblTotalH = 20;

    // Header Row
    doc.rect(L, y, W, tblHeadH).stroke();
    for (let i = 1; i < colX.length; i++) doc.moveTo(colX[i], y).lineTo(colX[i], y + tblHeadH).stroke();
    const headers = ['Sl\nNo.', 'Description of Goods', 'HSN/SAC', 'Part No.', 'Quantity'];
    headers.forEach((h, i) => {
      doc.font('Helvetica').fontSize(7.6).fillColor('#000000')
        .text(h, colX[i] + 4, i === 0 ? y + 2 : y + 7, { width: cols[i] - 8, align: i === 1 ? 'center' : 'center' });
    });
    y += tblHeadH;

    // Body Box
    doc.rect(L, y, W, tblBodyH).stroke();
    for (let i = 1; i < colX.length; i++) doc.moveTo(colX[i], y).lineTo(colX[i], y + tblBodyH).stroke();

    doc.font('Helvetica').fontSize(8.5).fillColor('#000000')
      .text('1', colX[0] + 4, y + 8, { width: cols[0] - 8, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(8.8)
      .text(plain.part_name || '—', colX[1] + 6, y + 8, { width: cols[1] - 12 });
    const subDesc = [plain.material_grade ? `Grade: ${plain.material_grade}` : '', plain.drawing_no ? `Drg: ${plain.drawing_no}` : ''].filter(Boolean).join(' • ');
    if (subDesc) {
      doc.font('Helvetica-Oblique').fontSize(7.8).fillColor('#334155')
        .text(subDesc, colX[1] + 10, y + 21, { width: cols[1] - 16 });
    }
    doc.font('Helvetica').fontSize(8.2).fillColor('#000000')
      .text(plain.hsn_code || '', colX[2] + 4, y + 8, { width: cols[2] - 8, align: 'center' })
      .text(plain.part_number || '', colX[3] + 4, y + 8, { width: cols[3] - 8, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(8.6)
      .text(qtyVal, colX[4] + 4, y + 8, { width: cols[4] - 8, align: 'right' });

    y += tblBodyH;

    // Total Row
    doc.rect(L, y, W, tblTotalH).stroke();
    for (let i = 1; i < colX.length; i++) doc.moveTo(colX[i], y).lineTo(colX[i], y + tblTotalH).stroke();
    doc.font('Helvetica').fontSize(8.2)
      .text('Total', colX[1] + 4, y + 6, { width: cols[1] - 10, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(8.6)
      .text(qtyVal, colX[4] + 4, y + 6, { width: cols[4] - 8, align: 'right' });

    y += tblTotalH;

    // E. & O.E + HSN/SAC Taxable Value Strip
    doc.rect(L, y, W, 14).stroke();
    doc.font('Helvetica-Oblique').fontSize(7.5).text('E. & O.E', L, y + 3, { width: W - 6, align: 'right' });
    y += 14;

    const taxSplitX = R - 80;
    doc.rect(L, y, W, 22).stroke();
    doc.moveTo(taxSplitX, y).lineTo(taxSplitX, y + 22).stroke();
    doc.font('Helvetica').fontSize(7.6)
      .text('HSN/SAC', L, y + 7, { width: taxSplitX - L, align: 'center' })
      .text('Taxable\nValue', taxSplitX + 4, y + 2, { width: 72, align: 'center' });
    y += 22;

    doc.rect(L, y, W, 16).stroke();
    doc.moveTo(taxSplitX, y).lineTo(taxSplitX, y + 16).stroke();
    doc.font('Helvetica-Bold').fontSize(8)
      .text('Total', L, y + 4, { width: taxSplitX - L - 6, align: 'right' });
    y += 16;

    // Tax Amount (in words) : NIL + Declaration space
    const taxWordsH = 68;
    doc.rect(L, y, W, taxWordsH).stroke();
    doc.font('Helvetica').fontSize(8).text('Tax Amount (in words)  :  ', L + 6, y + 6, { continued: true });
    doc.font('Helvetica-Bold').text('NIL');
    y += taxWordsH;

    // Bottom Sign-Off Split Box
    const signH = 54;
    const signMid = L + Math.round(W / 2) - 20;
    doc.rect(L, y, W, signH).stroke();
    doc.moveTo(signMid, y).lineTo(signMid, y + signH).stroke();
    doc.font('Helvetica').fontSize(8)
      .text('Recd. in Good Condition', L + 6, y + 6, { width: signMid - L - 12 });
    doc.font('Helvetica-Bold').fontSize(8.2)
      .text(`for ${String(brand.name || 'ULTRA MODE ENGINEERING').toUpperCase()}`, signMid + 6, y + 6, { width: R - signMid - 12, align: 'right' });
    doc.font('Helvetica').fontSize(8)
      .text('Authorised Signatory', signMid + 6, y + 38, { width: R - signMid - 12, align: 'right' });
    y += signH + 6;

    doc.font('Helvetica').fontSize(7.5).fillColor('#334155')
      .text('This is a Computer Generated Document', L, y, { width: W, align: 'center' });
  });

  return { filename: `Delivery-Note-${deliveryNo}.pdf`, buffer };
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

function fmtDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function getOpDurationSeconds(op) {
  if (!op) return 0;
  if (op.status === 'IN_PROGRESS' && op.started_at) {
    return Math.max(0, Math.floor((Date.now() - new Date(op.started_at).getTime()) / 1000));
  }
  if (op.started_at && op.ended_at) {
    return Math.max(0, Math.floor((new Date(op.ended_at).getTime() - new Date(op.started_at).getTime()) / 1000));
  }
  const mins = Number(op.run_time_mins || 0);
  if (mins > 0) {
    return Math.round(mins * 60);
  }
  return 0;
}

function fmtSimpleDuration(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (sec === 0) return '0s';
  if (sec < 60) return `${sec}s`;
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) {
    return remSec > 0 ? `${hrs}h ${mins}m ${remSec}s` : `${hrs}h ${mins}m`;
  }
  return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
}

function stageDisplayName(stage) {
  if (stage === 'CNC_QC') return 'CNC';
  if (stage === 'VMC_QC') return 'VMC';
  if (stage === 'ROUGHING') return 'Roughing';
  return stage || 'Machine';
}

function buildMachineTimeBreakdown(card) {
  const logs = Array.isArray(card.operationLogs) ? card.operationLogs : [];
  const machineGroups = new Map();

  for (const op of logs) {
    const stageLabel = stageDisplayName(op.stage);
    const machineLabel =
      op.machine_name ||
      (op.stage === 'CNC_QC' ? card.cncMachine?.name : op.stage === 'VMC_QC' ? card.vmcMachine?.name : card.roughingMachine?.name) ||
      `${stageLabel} Machine`;
    const key = `${op.stage}::${machineLabel}`;
    const sec = getOpDurationSeconds(op);

    if (!machineGroups.has(key)) {
      machineGroups.set(key, {
        stage: op.stage,
        stageLabel,
        machineName: machineLabel,
        runs: 0,
        reworkRuns: 0,
        seconds: 0,
        startedAt: op.started_at || null,
        endedAt: op.status === 'IN_PROGRESS' ? null : op.ended_at || null,
        status: op.status || 'COMPLETED',
        isRunning: op.status === 'IN_PROGRESS',
      });
    }
    const g = machineGroups.get(key);
    g.runs += 1;
    if (op.is_rework) g.reworkRuns += 1;
    g.seconds += sec;
    if (op.started_at && (!g.startedAt || new Date(op.started_at).getTime() < new Date(g.startedAt).getTime())) {
      g.startedAt = op.started_at;
    }
    if (op.status === 'IN_PROGRESS') {
      g.isRunning = true;
      g.status = 'IN PROGRESS';
      g.endedAt = null;
    } else if (!g.isRunning && op.ended_at && (!g.endedAt || new Date(op.ended_at).getTime() > new Date(g.endedAt).getTime())) {
      g.endedAt = op.ended_at;
    }
  }

  // Ensure required CNC / VMC stages appear clearly even if pending or only card timestamps exist
  const hasCncLog = logs.some((l) => l.stage === 'CNC_QC');
  if (!hasCncLog) {
    if (card.cnc_required === false) {
      machineGroups.set('CNC_QC::SKIPPED', {
        stage: 'CNC_QC',
        stageLabel: 'CNC',
        machineName: 'Not Used (Skipped)',
        runs: 0,
        reworkRuns: 0,
        seconds: 0,
        startedAt: null,
        endedAt: null,
        status: 'SKIPPED',
        isRunning: false,
      });
    } else {
      const fallbackSec =
        card.cnc_started_at && card.cnc_completed_at
          ? Math.max(0, Math.floor((new Date(card.cnc_completed_at).getTime() - new Date(card.cnc_started_at).getTime()) / 1000))
          : card.cnc_status === 'IN_PROGRESS' && card.cnc_started_at
            ? Math.max(0, Math.floor((Date.now() - new Date(card.cnc_started_at).getTime()) / 1000))
            : Math.round(Number(card.cnc_run_time_mins || 0) * 60);
      machineGroups.set('CNC_QC::FALLBACK', {
        stage: 'CNC_QC',
        stageLabel: 'CNC',
        machineName: card.cncMachine?.name || 'Not Assigned Yet',
        runs: fallbackSec > 0 || card.cnc_started_at ? 1 : 0,
        reworkRuns: 0,
        seconds: fallbackSec,
        startedAt: card.cnc_started_at || null,
        endedAt: card.cnc_completed_at || null,
        status: card.cnc_status || 'PENDING',
        isRunning: card.cnc_status === 'IN_PROGRESS',
      });
    }
  }

  const hasVmcLog = logs.some((l) => l.stage === 'VMC_QC');
  if (!hasVmcLog) {
    if (card.vmc_required === false) {
      machineGroups.set('VMC_QC::SKIPPED', {
        stage: 'VMC_QC',
        stageLabel: 'VMC',
        machineName: 'Not Used (Skipped)',
        runs: 0,
        reworkRuns: 0,
        seconds: 0,
        startedAt: null,
        endedAt: null,
        status: 'SKIPPED',
        isRunning: false,
      });
    } else {
      const fallbackSec =
        card.vmc_started_at && card.vmc_completed_at
          ? Math.max(0, Math.floor((new Date(card.vmc_completed_at).getTime() - new Date(card.vmc_started_at).getTime()) / 1000))
          : card.vmc_status === 'IN_PROGRESS' && card.vmc_started_at
            ? Math.max(0, Math.floor((Date.now() - new Date(card.vmc_started_at).getTime()) / 1000))
            : Math.round(Number(card.vmc_run_time_mins || 0) * 60);
      machineGroups.set('VMC_QC::FALLBACK', {
        stage: 'VMC_QC',
        stageLabel: 'VMC',
        machineName: card.vmcMachine?.name || 'Not Assigned Yet',
        runs: fallbackSec > 0 || card.vmc_started_at ? 1 : 0,
        reworkRuns: 0,
        seconds: fallbackSec,
        startedAt: card.vmc_started_at || null,
        endedAt: card.vmc_completed_at || null,
        status: card.vmc_status || 'PENDING',
        isRunning: card.vmc_status === 'IN_PROGRESS',
      });
    }
  }

  const stageOrder = { ROUGHING: 1, CNC_QC: 2, VMC_QC: 3 };
  const machines = Array.from(machineGroups.values()).sort(
    (a, b) => (stageOrder[a.stage] || 9) - (stageOrder[b.stage] || 9)
  );

  const cncSeconds = machines.filter((m) => m.stage === 'CNC_QC').reduce((sum, m) => sum + m.seconds, 0);
  const vmcSeconds = machines.filter((m) => m.stage === 'VMC_QC').reduce((sum, m) => sum + m.seconds, 0);
  const totalSeconds = machines.reduce((sum, m) => sum + m.seconds, 0);

  return { machines, cncSeconds, vmcSeconds, totalSeconds, logs };
}

async function generateMachineTimeReportPdf(routeCardId) {
  const card = await routeCardService.getRouteCardById(routeCardId);
  const breakdown = buildMachineTimeBreakdown(card);

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(doc, 'MACHINE EXECUTION TIME REPORT', card.route_card_no, new Date());

    // Job Card Info
    drawSectionTitle(doc, 'Job Card Details');
    drawKeyValueGrid(doc, [
      ['Job Card No', card.route_card_no],
      ['Current Stage', `${card.current_stage} (${card.status})`],
      ['Customer', card.customer?.company_name || card.customer_name || '—'],
      ['Customer PO', card.customer_po_no || '—'],
      ['Part Name', card.part_name || '—'],
      ['Part No / Grade', `${card.part_number || '—'} / ${card.material_grade || '—'}`],
      ['Quantity', `${card.quantity || 0} Pcs (Good: ${card.good_qty || 0}, Rej: ${card.rejected_qty || 0})`],
      ['Machines Required', [card.cnc_required !== false ? 'CNC' : null, card.vmc_required !== false ? 'VMC' : null].filter(Boolean).join(' + ') || 'None'],
    ]);

    // Highlight Summary Strip (CNC Time | VMC Time | Total Machine Time)
    doc.moveDown(0.5);
    const boxY = doc.y;
    const boxW = 165;
    const gap = 10;

    const cards = [
      {
        label: 'CNC EXECUTION TIME',
        value: card.cnc_required === false ? 'Not Used' : fmtSimpleDuration(breakdown.cncSeconds),
        sub: card.cnc_required === false ? 'Stage Skipped' : `${(breakdown.cncSeconds / 60).toFixed(2)} mins`,
        bg: '#eef2ff',
        border: '#c7d2fe',
        accent: '#3730a3',
      },
      {
        label: 'VMC EXECUTION TIME',
        value: card.vmc_required === false ? 'Not Used' : fmtSimpleDuration(breakdown.vmcSeconds),
        sub: card.vmc_required === false ? 'Stage Skipped' : `${(breakdown.vmcSeconds / 60).toFixed(2)} mins`,
        bg: '#f5f3ff',
        border: '#ddd6fe',
        accent: '#5b21b6',
      },
      {
        label: 'TOTAL EXECUTION TIME',
        value: fmtSimpleDuration(breakdown.totalSeconds),
        sub: `${(breakdown.totalSeconds / 60).toFixed(2)} mins total`,
        bg: '#ecfdf5',
        border: '#a7f3d0',
        accent: '#065f46',
      },
    ];

    cards.forEach((c, idx) => {
      const bx = 40 + idx * (boxW + gap);
      doc.save();
      doc.roundedRect(bx, boxY, boxW, 56, 6).fillAndStroke(c.bg, c.border);
      doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7.5).text(c.label, bx + 10, boxY + 9, { width: boxW - 20 });
      doc.fillColor(c.accent).font('Helvetica-Bold').fontSize(15).text(c.value, bx + 10, boxY + 21, { width: boxW - 20 });
      doc.fillColor('#64748b').font('Helvetica').fontSize(7.5).text(c.sub, bx + 10, boxY + 41, { width: boxW - 20 });
      doc.restore();
    });
    doc.y = boxY + 68;

    // Machine-Wise Execution Summary Table (with real Start Time & End Time)
    drawSectionTitle(doc, 'Machine-Wise Execution Time Summary (Real Start → End Time)');
    const summaryRows = breakdown.machines.map((m) => [
      m.stageLabel,
      m.machineName,
      m.status === 'SKIPPED' ? '—' : fmtDateTime(m.startedAt),
      m.status === 'SKIPPED' ? '—' : m.isRunning ? 'Running Now' : fmtDateTime(m.endedAt),
      m.runs > 0 ? `${m.runs}` : '—',
      m.status === 'SKIPPED' ? '—' : `${fmtSimpleDuration(m.seconds)} (${(m.seconds / 60).toFixed(2)}m)`,
    ]);
    summaryRows.push([
      'TOTAL',
      'All Machines Combined',
      '',
      '',
      `${breakdown.logs.length}`,
      `${fmtSimpleDuration(breakdown.totalSeconds)} (${(breakdown.totalSeconds / 60).toFixed(2)}m)`,
    ]);

    drawSimpleTable(
      doc,
      ['Process', 'Machine Name', 'Start Time', 'End Time', 'Runs', 'Execution Time'],
      summaryRows,
      [50, 125, 105, 105, 35, 95]
    );

    // Run-by-Run Detail Table (if runs exist)
    if (breakdown.logs.length > 0) {
      drawSectionTitle(doc, 'Run-by-Run Machine Execution Log');
      const runRows = breakdown.logs.map((op) => {
        const sec = getOpDurationSeconds(op);
        return [
          `${stageDisplayName(op.stage)} #${op.run_no}${op.is_rework ? ' (RW)' : ''}`,
          op.machine_name || '—',
          op.operator_name || '—',
          fmtDateTime(op.started_at),
          op.status === 'IN_PROGRESS' ? 'Running Now' : fmtDateTime(op.ended_at),
          `${fmtSimpleDuration(sec)}`,
        ];
      });
      drawSimpleTable(
        doc,
        ['Stage / Run', 'Machine', 'Operator', 'Start Time', 'End Time', 'Execution Time'],
        runRows,
        [68, 110, 62, 102, 102, 71]
      );
    }

    drawFooter(doc, `Machine Execution Time Report — ${card.route_card_no}`);
  });

  return { filename: `Machine-Time-Report-${card.route_card_no}.pdf`, buffer };
}

async function generateMachineTimeSummaryPdf(filters = {}, user = null) {
  const cards = await routeCardService.listRouteCards(filters, user);

  let grandCncSec = 0;
  let grandVmcSec = 0;
  let grandTotalSec = 0;

  const rows = cards.map((card) => {
    const b = buildMachineTimeBreakdown(card);
    grandCncSec += b.cncSeconds;
    grandVmcSec += b.vmcSeconds;
    grandTotalSec += b.totalSeconds;

    const cncList = b.machines.filter((m) => m.stage === 'CNC_QC' && m.status !== 'SKIPPED');
    const vmcList = b.machines.filter((m) => m.stage === 'VMC_QC' && m.status !== 'SKIPPED');

    const formatStageCell = (required, list, totalSec) => {
      if (required === false) return 'Not Used';
      const names = list.map((m) => m.machineName).filter((n) => n && n !== 'Not Assigned Yet');
      const starts = list.map((m) => m.startedAt).filter(Boolean).map((d) => new Date(d).getTime()).filter((t) => !Number.isNaN(t));
      const anyRunning = list.some((m) => m.isRunning);
      const ends = list.map((m) => m.endedAt).filter(Boolean).map((d) => new Date(d).getTime()).filter((t) => !Number.isNaN(t));
      const lines = [fmtSimpleDuration(totalSec)];
      if (names.length) lines.push(names.join(', '));
      if (starts.length) lines.push(`S: ${fmtDateTime(new Date(Math.min(...starts)))}`);
      if (anyRunning) lines.push('E: Running Now');
      else if (ends.length) lines.push(`E: ${fmtDateTime(new Date(Math.max(...ends)))}`);
      return lines.join('\n');
    };

    const cncText = formatStageCell(card.cnc_required, cncList, b.cncSeconds);
    const vmcText = formatStageCell(card.vmc_required, vmcList, b.vmcSeconds);

    return [
      card.route_card_no,
      `${card.part_name || '—'}\n(${card.customer?.company_name || card.customer_name || '—'})`,
      cncText,
      vmcText,
      fmtSimpleDuration(b.totalSeconds),
    ];
  });

  rows.push([
    'TOTAL',
    `${cards.length} Job Card(s)`,
    fmtSimpleDuration(grandCncSec),
    fmtSimpleDuration(grandVmcSec),
    fmtSimpleDuration(grandTotalSec),
  ]);

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(doc, 'ALL JOB CARDS - MACHINE TIME', `${cards.length} JOBS`, new Date());

    drawSectionTitle(doc, 'Job Card Wise CNC & VMC Machine Execution Time');
    drawSimpleTable(
      doc,
      ['Job Card No', 'Part / Customer', 'CNC Machine & Time', 'VMC Machine & Time', 'Total Time'],
      rows,
      [82, 138, 112, 112, 71]
    );

    drawFooter(doc, 'CNC & VMC Machine Execution Time Summary Report');
  });

  return { filename: `Machine-Execution-Time-Summary.pdf`, buffer };
}

async function generateCmmInspectionReportPdf(routeCardId, stage = 'CNC_QC') {
  const card = await routeCardService.getRouteCardById(parseInt(routeCardId, 10));
  if (!card) throw new Error('Route card not found');

  const normStage = String(stage || 'CNC_QC').toUpperCase();
  const stageOps = (card.operations || []).filter((o) => o.stage === normStage);
  const latestOp = stageOps[stageOps.length - 1] || null;
  const stageQc = (card.qcInspections || []).filter((q) => q.qc_gate === normStage);
  const latestQc = stageQc[stageQc.length - 1] || null;

  const inspectedBy = latestQc?.inspector_name || latestOp?.operator_name || 'Operator';
  const inspQty = Number(latestQc?.qty_inspected ?? card.quantity ?? 0);
  const okQty = Number(latestQc?.qty_accepted ?? card.good_qty ?? 0);
  const rejQty = Number(latestQc?.qty_rejected ?? card.rejected_qty ?? 0);
  const reworkQty = Number(latestQc?.qty_rework ?? card.rework_qty ?? 0);
  const dateStr = fmtDate(latestQc?.created_at || latestOp?.ended_at || new Date());

  const buffer = await buildPdfBuffer((doc) => {
    const startX = 35;
    const width = 525;

    // Company Header Box
    doc.rect(startX, 28, width, 38).lineWidth(0.9).stroke('#0f172a');
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a').text('Ultramode Engineering', startX + 10, 34, { width: width - 20, align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor('#334155').text('Sr no 134/1/2/2, Dalvi wadi, Dhayari, near Naned phata, Pune-411041', startX + 10, 49, { width: width - 20, align: 'center' });

    // Report Title Bar
    doc.rect(startX, 66, width, 20).fill('#f8fafc').stroke('#0f172a');
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text('IN PROCESS INSPECTION REPORT', startX, 71, { width, align: 'center' });

    // Metadata 3-Column Grid (Part Name/No | Inspection/OK/Rej/Rework Qty | Date/Inspected by)
    const my = 86;
    doc.rect(startX, my, width, 36).stroke('#0f172a');
    doc.moveTo(startX + 205, my).lineTo(startX + 205, my + 36).stroke('#0f172a');
    doc.moveTo(startX + 385, my).lineTo(startX + 385, my + 36).stroke('#0f172a');
    doc.moveTo(startX, my + 18).lineTo(startX + width, my + 18).stroke('#0f172a');

    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a');
    doc.text(`Part Name: ${card.part_name || '—'}`, startX + 5, my + 5, { width: 195 });
    doc.text(`Part No : ${card.part_number || card.route_card_no}`, startX + 5, my + 23, { width: 195 });

    doc.text(`Inspection qty- ${inspQty}`, startX + 210, my + 5, { width: 85 });
    doc.text(`Rej qty- ${rejQty}`, startX + 300, my + 5, { width: 80 });
    doc.text(`OK qty- ${okQty}`, startX + 210, my + 23, { width: 85 });
    doc.text(`Rework qty- ${reworkQty}`, startX + 300, my + 23, { width: 80 });

    doc.text(`Date- ${dateStr}`, startX + 390, my + 5, { width: 130 });
    doc.text(`Inspected by- ${inspectedBy}`, startX + 390, my + 23, { width: 130 });

    // Table Header: Description (Sr.No | Parameters | Specifications) + Observation (10 cols)
    const ty = my + 36;
    const descW = 205;
    const obsW = width - descW; // 320 -> 10 cols of 32 each
    const colW = 32;

    doc.rect(startX, ty, descW, 16).fill('#f1f5f9').stroke('#0f172a');
    doc.rect(startX + descW, ty, obsW, 16).fill('#f1f5f9').stroke('#0f172a');
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a');
    doc.text('Description', startX, ty + 4, { width: descW, align: 'center' });
    doc.text('Observation', startX + descW, ty + 4, { width: obsW, align: 'center' });

    const subY = ty + 16;
    doc.rect(startX, subY, 32, 18).stroke('#0f172a');
    doc.rect(startX + 32, subY, 83, 18).stroke('#0f172a');
    doc.rect(startX + 115, subY, 90, 18).stroke('#0f172a');
    doc.text('Sr.No', startX + 2, subY + 5, { width: 28, align: 'center' });
    doc.text('Parameters', startX + 34, subY + 5, { width: 79, align: 'center' });
    doc.text('Specifications', startX + 117, subY + 5, { width: 86, align: 'center' });
    for (let k = 0; k < 10; k++) {
      doc.rect(startX + descW + k * colW, subY, colW, 18).stroke('#0f172a');
      doc.text(String(k + 1), startX + descW + k * colW, subY + 5, { width: colW, align: 'center' });
    }

    // Parameter Rows
    const paramRows = [
      ['1', `${normStage === 'VMC_QC' ? 'VMC' : 'CNC'} Run`, `${latestOp?.machine?.machine_code || 'M/C'} (${fmtSimpleDuration(stageOps.reduce((s, o) => s + getOpDurationSeconds(o), 0))})`],
      ['2', 'Dimensional Check', latestQc?.defect_reason || 'As per Drawing'],
      ['3', 'Visual / Surface', latestQc?.decision === 'PASS' ? 'OK / Free from Burr' : latestQc?.decision || 'Checked'],
      ['4', 'Start / End Time', `${fmtDateTime(latestOp?.started_at || card.cnc_started_at)} to ${fmtDateTime(latestOp?.ended_at || card.cnc_completed_at)}`],
      ['5', 'Batch / Heat No.', card.rm_heat_number || '—'],
    ];

    let ry = subY + 18;
    const rowH = 30;
    doc.font('Helvetica').fontSize(6.8).fillColor('#0f172a');
    for (const r of paramRows) {
      doc.rect(startX, ry, 32, rowH).stroke('#0f172a');
      doc.rect(startX + 32, ry, 83, rowH).stroke('#0f172a');
      doc.rect(startX + 115, ry, 90, rowH).stroke('#0f172a');
      doc.text(r[0], startX + 2, ry + 10, { width: 28, align: 'center' });
      doc.text(r[1], startX + 35, ry + 8, { width: 77 });
      doc.text(r[2], startX + 118, ry + 5, { width: 84 });
      for (let k = 0; k < 10; k++) {
        doc.rect(startX + descW + k * colW, ry, colW, rowH).stroke('#0f172a');
      }
      ry += rowH;
    }

    drawFooter(doc, `ULTRAMODE ENGINEERING • IN PROCESS INSPECTION REPORT (${card.route_card_no})`);
  });

  return { filename: `In-Process-Inspection-${card.route_card_no}-${normStage}.pdf`, buffer };
}

async function generatePdirReportPdf(routeCardId) {
  const card = await routeCardService.getRouteCardById(parseInt(routeCardId, 10));
  if (!card) throw new Error('Route card not found');

  const finalQc = (card.qcInspections || []).find((q) => q.qc_gate === 'FINAL_INSPECTION') || null;
  const qty = Number(card.good_qty || card.quantity || 0);
  const dateStr = fmtDate(card.marking_completed_at || card.final_qc_at || new Date());

  const buffer = await buildPdfBuffer((doc) => {
    const startX = 30;
    const width = 535;

    // Header Box
    doc.rect(startX, 25, width, 30).lineWidth(0.9).stroke('#0f172a');
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a').text('ULTRAMODE ENGINEERING', startX, 31, { width, align: 'center' });
    doc.font('Helvetica').fontSize(7).fillColor('#334155').text('UF-QA-07/R-00', startX + width - 75, 34, { width: 70, align: 'right' });

    doc.rect(startX, 55, width, 16).fill('#f8fafc').stroke('#0f172a');
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text('PRE-DESPATCH INSPECTION REPORT', startX, 59, { width, align: 'center' });

    // Metadata Grid
    const my = 71;
    doc.rect(startX, my, width, 48).stroke('#0f172a');
    doc.moveTo(startX, my + 16).lineTo(startX + width, my + 16).stroke('#0f172a');
    doc.moveTo(startX, my + 32).lineTo(startX + width, my + 32).stroke('#0f172a');
    doc.moveTo(startX + 210, my).lineTo(startX + 210, my + 48).stroke('#0f172a');
    doc.moveTo(startX + 350, my).lineTo(startX + 350, my + 48).stroke('#0f172a');

    doc.font('Helvetica-Bold').fontSize(7).fillColor('#0f172a');
    doc.text(`CUSTOMER NAME: ${card.customer?.company_name || card.customer_name || '—'}`, startX + 4, my + 5, { width: 202 });
    doc.text(`PO NUMBER: ${card.customer_po_no || '—'}`, startX + 214, my + 5, { width: 132 });
    doc.text(`Date: ${dateStr}`, startX + 354, my + 5, { width: 175 });

    doc.text(`Part Name.: ${card.part_name || '—'}`, startX + 4, my + 21, { width: 202 });
    doc.text(`REPORT NO.: ${card.final_inspection_cert_no || card.route_card_no}`, startX + 214, my + 21, { width: 132 });
    doc.text(`Delivery Note: ${card.challan_no || card.route_card_no}  |  Qty: ${qty}`, startX + 354, my + 21, { width: 175 });

    doc.text(`Part No. / Drawing No: ${card.part_number || card.route_card_no}`, startX + 4, my + 37, { width: 202 });
    doc.text(`Heat / Batch: ${card.rm_heat_number || '—'}`, startX + 214, my + 37, { width: 132 });
    doc.text(`Serials: ${card.marking_serial_from || '—'} .. ${card.marking_serial_to || '—'}`, startX + 354, my + 37, { width: 175 });

    // Table Header: Sr No. | Parameter | Specification | OBSERVATION (1..10) | REMARKS
    const ty = my + 48;
    const wSr = 28;
    const wParam = 105;
    const wSpec = 82;
    const wObs = 25; // 10 * 25 = 250
    const wRem = width - (wSr + wParam + wSpec + 10 * wObs); // 70

    doc.rect(startX, ty, wSr, 26).fill('#f1f5f9').stroke('#0f172a');
    doc.rect(startX + wSr, ty, wParam, 26).fill('#f1f5f9').stroke('#0f172a');
    doc.rect(startX + wSr + wParam, ty, wSpec, 26).fill('#f1f5f9').stroke('#0f172a');
    doc.rect(startX + wSr + wParam + wSpec, ty, 10 * wObs, 13).fill('#f1f5f9').stroke('#0f172a');
    doc.rect(startX + wSr + wParam + wSpec + 10 * wObs, ty, wRem, 26).fill('#f1f5f9').stroke('#0f172a');

    doc.font('Helvetica-Bold').fontSize(7).fillColor('#0f172a');
    doc.text('Sr No.', startX + 2, ty + 9, { width: wSr - 4, align: 'center' });
    doc.text('Parameter', startX + wSr + 2, ty + 9, { width: wParam - 4, align: 'center' });
    doc.text('Specification', startX + wSr + wParam + 2, ty + 9, { width: wSpec - 4, align: 'center' });
    doc.text('OBSERVATION', startX + wSr + wParam + wSpec, ty + 3, { width: 10 * wObs, align: 'center' });
    doc.text('REMARKS', startX + wSr + wParam + wSpec + 10 * wObs + 2, ty + 9, { width: wRem - 4, align: 'center' });

    for (let k = 0; k < 10; k++) {
      doc.rect(startX + wSr + wParam + wSpec + k * wObs, ty + 13, wObs, 13).stroke('#0f172a');
      doc.text(String(k + 1), startX + wSr + wParam + wSpec + k * wObs, ty + 16, { width: wObs, align: 'center' });
    }

    const pdirRows = [
      ['1', 'Dimensional Check', finalQc?.defect_reason || 'As per Drawing', 'OK'],
      ['2', 'Surface Finish / Coating', card.coating_type || 'Standard', 'OK'],
      ['3', 'Heat Treatment / Hardness', card.heat_treatment_required ? 'Verified' : 'N/A', 'OK'],
      ['4', 'Part Marking / Serial', card.marking_type || 'Laser / QR', 'OK'],
      ['5', 'Visual Inspection', 'Free from Burr / Dent', 'OK'],
    ];

    let ry = ty + 26;
    doc.font('Helvetica').fontSize(7).fillColor('#0f172a');
    for (const r of pdirRows) {
      doc.rect(startX, ry, wSr, 22).stroke('#0f172a');
      doc.rect(startX + wSr, ry, wParam, 22).stroke('#0f172a');
      doc.rect(startX + wSr + wParam, ry, wSpec, 22).stroke('#0f172a');
      doc.text(r[0], startX + 2, ry + 7, { width: wSr - 4, align: 'center' });
      doc.text(r[1], startX + wSr + 4, ry + 7, { width: wParam - 8 });
      doc.text(r[2], startX + wSr + wParam + 4, ry + 7, { width: wSpec - 8 });
      for (let k = 0; k < 10; k++) {
        doc.rect(startX + wSr + wParam + wSpec + k * wObs, ry, wObs, 22).stroke('#0f172a');
      }
      doc.rect(startX + wSr + wParam + wSpec + 10 * wObs, ry, wRem, 22).stroke('#0f172a');
      doc.text(r[3], startX + wSr + wParam + wSpec + 10 * wObs + 2, ry + 7, { width: wRem - 4, align: 'center' });
      ry += 22;
    }

    // Footer Grid
    doc.rect(startX, ry, width, 42).stroke('#0f172a');
    doc.moveTo(startX, ry + 21).lineTo(startX + width, ry + 21).stroke('#0f172a');
    doc.font('Helvetica-Bold').fontSize(7).fillColor('#0f172a');
    doc.text(`SUPP. REMARKS: ${card.remarks || '—'}`, startX + 5, ry + 6);
    doc.text('REMARKS: ACCEPTED / REJECTED / COND. ACCEPTED', startX + 300, ry + 6);
    doc.text(`Inspected By: ${finalQc?.inspector_name || 'Admin'}`, startX + 5, ry + 27);
    doc.text('Approved By: Admin', startX + 220, ry + 27);
    doc.text(`Date: ${dateStr}`, startX + 400, ry + 27);
  });

  return { filename: `PDIR-${card.route_card_no}.pdf`, buffer };
}

function numberToWordsInr(amount) {
  const num = Math.round(Number(amount || 0));
  if (num === 0) return 'Zero';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function twoDigits(n) {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`;
  }
  function threeDigits(n) {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${h && r ? ' ' : ''}${r ? twoDigits(r) : ''}`;
  }

  let rem = num;
  const parts = [];
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;

  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rem) parts.push(threeDigits(rem));
  return parts.join(' ').trim();
}

function fmtInrNum(val) {
  return Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtShortDate(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d.getDate()).padStart(2, '0')}-${months[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
}

function renderTallyQuotationDoc(doc, {
  isExport,
  docTitle,
  docNoLabel,
  quoteNo,
  dateStr,
  shortDateStr,
  paymentTerms,
  poRef,
  otherRef,
  country,
  termsOfDelivery,
  custName,
  custAddr,
  custGstin,
  custState,
  gstStateCode,
  isIntraState,
  items,
  subtotal,
  totalQty,
  cgst,
  sgst,
  igst,
  roundOff,
  grandTotal,
}) {
  const L = 32;
  const W = 531;
  const resolvedTitle = docTitle !== undefined ? docTitle : (isExport ? null : 'QUOTATION');
  const topY = resolvedTitle ? 46 : 26;
  const bottomY = 786;

  if (resolvedTitle) {
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#000000')
      .text(resolvedTitle, L, 24, { width: W, align: 'center' });
  }

  doc.lineWidth(0.75).strokeColor('#000000').rect(L, topY, W, bottomY - topY).stroke();

  const leftW = 266;
  const rightW = W - leftW;
  const splitX = L + leftW;
  const headerH = isExport ? 252 : 248;

  doc.moveTo(splitX, topY).lineTo(splitX, topY + headerH).stroke();

  // Seller Block
  const sellerH = 88;
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#000000')
    .text('ULTRA MODE ENGINEERING', L + 6, topY + 6, { width: leftW - 12 });
  doc.font('Helvetica').fontSize(8).fillColor('#000000')
    .text('S No 134/1/2/2 Dalviwadi,', L + 6, topY + 20, { width: leftW - 12 })
    .text('Dhayari Near Nanded Phata,', L + 6, topY + 31, { width: leftW - 12 })
    .text('Pune-411041', L + 6, topY + 42, { width: leftW - 12 })
    .text('GSTIN/UIN: 27ADBPC6175G1ZQ', L + 6, topY + 53, { width: leftW - 12 })
    .text('State Name : Maharashtra, Code : 27', L + 6, topY + 64, { width: leftW - 12 })
    .text('E-Mail : niket@ultramodeeng.com', L + 6, topY + 75, { width: leftW - 12 });

  // Consignee (Ship to)
  const consY = topY + sellerH;
  const consH = isExport ? 82 : 80;
  doc.moveTo(L, consY).lineTo(splitX, consY).stroke();
  doc.font('Helvetica').fontSize(7.5).text('Consignee (Ship to)', L + 6, consY + 4);
  doc.font('Helvetica-Bold').fontSize(8.5).text(custName, L + 6, consY + 15, { width: leftW - 12 });
  if (isExport) {
    doc.font('Helvetica').fontSize(7.8)
      .text(custAddr, L + 6, consY + 27, { width: leftW - 12, height: 48 });
  } else {
    doc.font('Helvetica').fontSize(7.8)
      .text(custAddr, L + 6, consY + 27, { width: leftW - 12, height: 26 })
      .text(`GSTIN/UIN     : ${custGstin}`, L + 6, consY + 55, { width: leftW - 12 })
      .text(`State Name    : ${custState}, Code : ${gstStateCode}`, L + 6, consY + 66, { width: leftW - 12 });
  }

  // Buyer (Bill to)
  const buyY = consY + consH;
  doc.moveTo(L, buyY).lineTo(splitX, buyY).stroke();
  doc.font('Helvetica').fontSize(7.5).text('Buyer (Bill to)', L + 6, buyY + 4);
  doc.font('Helvetica-Bold').fontSize(8.5).text(custName, L + 6, buyY + 15, { width: leftW - 12 });
  if (isExport) {
    doc.font('Helvetica').fontSize(7.8)
      .text(custAddr, L + 6, buyY + 27, { width: leftW - 12, height: 48 });
  } else {
    doc.font('Helvetica').fontSize(7.8)
      .text(custAddr, L + 6, buyY + 27, { width: leftW - 12, height: 26 })
      .text(`GSTIN/UIN     : ${custGstin}`, L + 6, buyY + 55, { width: leftW - 12 })
      .text(`State Name    : ${custState}, Code : ${gstStateCode}`, L + 6, buyY + 66, { width: leftW - 12 });
  }

  // Right Metadata Grid
  const rColW = rightW / 2;
  const rMidX = splitX + rColW;
  const metaGridH = 104;
  const rowHeights = [26, 26, 26, 26];
  let ry = topY;

  const rightRows = [
    [docNoLabel || (isExport ? 'Voucher No.' : 'Quotation No.'), quoteNo, 'Dated', isExport ? shortDateStr : dateStr],
    ['', '', 'Mode/Terms of Payment', paymentTerms || ''],
    ["Buyer's Ref./Order No.", poRef, 'Other References', otherRef || ''],
    ['Dispatched through', '', 'Destination', ''],
  ];

  doc.moveTo(rMidX, topY).lineTo(rMidX, topY + metaGridH).stroke();
  rightRows.forEach((row, idx) => {
    const rh = rowHeights[idx];
    if (idx > 0) doc.moveTo(splitX, ry).lineTo(L + W, ry).stroke();
    doc.font('Helvetica').fontSize(7.5).text(row[0], splitX + 5, ry + 3, { width: rColW - 10 });
    doc.font('Helvetica-Bold').fontSize(idx === 0 && quoteNo.length > 18 ? 7.2 : 8.5)
      .text(row[1], splitX + 5, ry + 13, { width: rColW - 10, height: 12, ellipsis: true });
    doc.font('Helvetica').fontSize(7.5).text(row[2], rMidX + 5, ry + 3, { width: rColW - 10 });
    doc.font('Helvetica-Bold').fontSize(8.5)
      .text(row[3], rMidX + 5, ry + 13, { width: rColW - 10 });
    ry += rh;
  });

  if (isExport) {
    doc.moveTo(splitX, ry).lineTo(L + W, ry).stroke();
    doc.font('Helvetica').fontSize(7.5).text('Country:  ', splitX + 5, ry + 4, { continued: true })
      .font('Helvetica-Bold').fontSize(8.5).text(country || '—');
    ry += 16;
  }

  doc.moveTo(splitX, ry).lineTo(L + W, ry).stroke();
  doc.font('Helvetica').fontSize(7.5).text('Terms of Delivery', splitX + 5, ry + 4);
  if (termsOfDelivery) {
    doc.font('Helvetica-Bold').fontSize(8.5)
      .text(termsOfDelivery, splitX + 5, ry + 16, { width: rightW - 12 });
  }

  // Items Table
  const tableTopY = topY + headerH;
  const tableFooterY = bottomY - 122;
  const totalRowH = 20;
  const itemsBottomY = tableFooterY - totalRowH;

  doc.moveTo(L, tableTopY).lineTo(L + W, tableTopY).stroke();

  const cols = isExport
    ? [
        { label: 'Sl\nNo.', w: 22, align: 'center' },
        { label: 'Description of Goods', w: 160, align: 'left' },
        { label: 'HSN/SAC', w: 52, align: 'center' },
        { label: 'Due on', w: 48, align: 'center' },
        { label: 'Quantity', w: 56, align: 'right' },
        { label: 'Rate', w: 52, align: 'right' },
        { label: 'per', w: 28, align: 'center' },
        { label: 'Disc. %', w: 35, align: 'center' },
        { label: 'Amount', w: 78, align: 'right' },
      ]
    : [
        { label: 'Sl\nNo.', w: 24, align: 'center' },
        { label: 'Description of Goods and Services', w: 186, align: 'left' },
        { label: 'HSN/SAC', w: 56, align: 'center' },
        { label: 'Quantity', w: 60, align: 'right' },
        { label: 'Rate', w: 58, align: 'right' },
        { label: 'per', w: 32, align: 'center' },
        { label: 'Disc. %', w: 38, align: 'center' },
        { label: 'Amount', w: 77, align: 'right' },
      ];

  const colHeaderH = 24;
  let cx = L;
  cols.forEach((col, i) => {
    if (i > 0) doc.moveTo(cx, tableTopY).lineTo(cx, itemsBottomY).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor('#000000')
      .text(col.label, cx + 2, tableTopY + 4, { width: col.w - 4, align: 'center' });
    cx += col.w;
  });
  doc.moveTo(L, tableTopY + colHeaderH).lineTo(L + W, tableTopY + colHeaderH).stroke();

  let iy = tableTopY + colHeaderH + 6;
  const maxItemY = isExport ? itemsBottomY - 12 : itemsBottomY - 68;
  items.forEach((it, idx) => {
    const rowStep = isExport && it.partNo ? 28 : 18;
    if (iy + rowStep > maxItemY) return;

    if (isExport) {
      let rx = L;
      const qtyTxt = `${Number(it.quantity).toFixed(2)} ${it.per}`;
      doc.font('Helvetica').fontSize(7.8).text(String(idx + 1), rx + 2, iy, { width: cols[0].w - 4, align: 'center' });
      rx += cols[0].w;
      doc.font('Helvetica-Bold').fontSize(8).text(it.description, rx + 4, iy, { width: cols[1].w - 8, align: 'left' });
      if (it.partNo) {
        doc.font('Helvetica-Oblique').fontSize(7.5).text(it.partNo, rx + 10, iy + 11, { width: cols[1].w - 14, align: 'left' });
      }
      rx += cols[1].w;
      doc.font('Helvetica').fontSize(7.8).text(it.hsn, rx + 2, iy, { width: cols[2].w - 4, align: 'center' });
      rx += cols[2].w;
      doc.font('Helvetica-Oblique').fontSize(7.5).text(it.dueOn || shortDateStr, rx + 2, iy, { width: cols[3].w - 4, align: 'center' });
      rx += cols[3].w;
      doc.font('Helvetica-Bold').fontSize(7.8).text(qtyTxt, rx + 2, iy, { width: cols[4].w - 5, align: 'right' });
      rx += cols[4].w;
      doc.font('Helvetica').fontSize(7.8).text(fmtInrNum(it.rate), rx + 2, iy, { width: cols[5].w - 5, align: 'right' });
      rx += cols[5].w;
      doc.font('Helvetica').fontSize(7.8).text(it.per, rx + 2, iy, { width: cols[6].w - 4, align: 'center' });
      rx += cols[6].w;
      doc.font('Helvetica').fontSize(7.8).text(it.discPct || '', rx + 2, iy, { width: cols[7].w - 4, align: 'center' });
      rx += cols[7].w;
      doc.font('Helvetica-Bold').fontSize(8).text(fmtInrNum(it.amount), rx + 2, iy, { width: cols[8].w - 6, align: 'right' });
    } else {
      const vals = [
        String(idx + 1),
        it.description,
        it.hsn,
        `${Number(it.quantity).toFixed(2)} ${it.per}`,
        fmtInrNum(it.rate),
        it.per,
        it.discPct || '',
        fmtInrNum(it.amount),
      ];
      let rx = L;
      cols.forEach((col, cIdx) => {
        const useBold = cIdx === 1 || cIdx === 3 || cIdx === 7;
        doc.font(useBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.8)
          .text(vals[cIdx], rx + 4, iy, { width: col.w - 8, align: col.align });
        rx += col.w;
      });
    }
    iy += rowStep;
  });

  const amtColW = cols[cols.length - 1].w;
  const amtColX = L + W - amtColW;
  const descColX = L + cols[0].w;
  const descColW = cols[1].w;

  if (!isExport) {
    let taxY = iy + 10;
    const taxBlockMinY = itemsBottomY - 68;
    if (taxY < taxBlockMinY) taxY = taxBlockMinY;

    doc.moveTo(amtColX, taxY - 4).lineTo(L + W, taxY - 4).stroke();
    doc.font('Helvetica').fontSize(8)
      .text(fmtInrNum(subtotal), amtColX + 4, taxY, { width: amtColW - 8, align: 'right' });
    taxY += 14;

    if (isIntraState) {
      doc.font('Helvetica-Bold').fontSize(8)
        .text('CGST', descColX + 4, taxY, { width: descColW - 8, align: 'right' })
        .text(fmtInrNum(cgst), amtColX + 4, taxY, { width: amtColW - 8, align: 'right' });
      taxY += 13;
      doc.font('Helvetica-Bold').fontSize(8)
        .text('SGST', descColX + 4, taxY, { width: descColW - 8, align: 'right' })
        .text(fmtInrNum(sgst), amtColX + 4, taxY, { width: amtColW - 8, align: 'right' });
      taxY += 13;
    } else {
      doc.font('Helvetica-Bold').fontSize(8)
        .text('IGST', descColX + 4, taxY, { width: descColW - 8, align: 'right' })
        .text(fmtInrNum(igst), amtColX + 4, taxY, { width: amtColW - 8, align: 'right' });
      taxY += 13;
    }

    if (roundOff !== 0) {
      const roPrefix = roundOff < 0 ? 'Less : ' : 'Add : ';
      const roStr = roundOff < 0 ? `(-)${Math.abs(roundOff).toFixed(2)}` : `${roundOff.toFixed(2)}`;
      doc.font('Helvetica-Oblique').fontSize(7.8)
        .text(roPrefix, descColX + 4, taxY, { width: descColW - 90, align: 'left' });
      doc.font('Helvetica-Bold').fontSize(8)
        .text('Round Off', descColX + 4, taxY, { width: descColW - 8, align: 'right' })
        .text(roStr, amtColX + 4, taxY, { width: amtColW - 8, align: 'right' });
    }
  }

  // Total Row
  doc.moveTo(L, itemsBottomY).lineTo(L + W, itemsBottomY).stroke();
  let tx = L;
  cols.forEach((col, i) => {
    if (i > 0) doc.moveTo(tx, itemsBottomY).lineTo(tx, tableFooterY).stroke();
    tx += col.w;
  });
  const qtyColIdx = isExport ? 4 : 3;
  const qtyColX = L + cols.slice(0, qtyColIdx).reduce((s, c) => s + c.w, 0);
  const qtyColW = cols[qtyColIdx].w;
  const displayTotal = isExport ? subtotal : grandTotal;
  doc.font('Helvetica').fontSize(8)
    .text('Total', descColX + 4, itemsBottomY + 6, { width: descColW - 8, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(8.2)
    .text(`${totalQty.toFixed(2)} NOS`, qtyColX + 2, itemsBottomY + 6, { width: qtyColW - 5, align: 'right' })
    .text(`Rs. ${fmtInrNum(displayTotal)}`, amtColX + 2, itemsBottomY + 6, { width: amtColW - 6, align: 'right' });

  // Footer
  doc.moveTo(L, tableFooterY).lineTo(L + W, tableFooterY).stroke();
  doc.font('Helvetica').fontSize(7.5)
    .text('Amount Chargeable (in words)', L + 6, tableFooterY + 5);
  doc.font('Helvetica-Oblique').fontSize(7.5)
    .text('E. & O.E', L + W - 60, tableFooterY + 5, { width: 54, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(8.5)
    .text(`INR ${numberToWordsInr(Math.round(displayTotal))} Only`, L + 6, tableFooterY + 17, { width: W - 12 });

  const sigW = 205;
  const sigH = 54;
  const sigX = L + W - sigW;
  const sigY = bottomY - sigH;
  doc.rect(sigX, sigY, sigW, sigH).stroke();
  doc.font('Helvetica-Bold').fontSize(8)
    .text('for ULTRA MODE ENGINEERING', sigX + 6, sigY + 6, { width: sigW - 12, align: 'right' });
  doc.font('Helvetica').fontSize(8)
    .text('Authorised Signatory', sigX + 6, bottomY - 14, { width: sigW - 12, align: 'right' });

  doc.font('Helvetica').fontSize(8).fillColor('#000000')
    .text('This is a Computer Generated Document', L, bottomY + 6, { width: W, align: 'center' });
}

async function generateOrderConfirmationPdf(quotationId, options = {}) {
  const isQuotation = Boolean(options?.isQuotation);
  const hsnOverride = options?.hsnOverride ? String(options.hsnOverride).trim() : '';
  const quote = await Inquiry.findByPk(parseInt(quotationId, 10), {
    include: [
      { model: Customer, as: 'customer' },
      { model: Estimation, as: 'estimations' },
    ],
  });
  if (!quote) {
    const err = new Error('Quotation / Inquiry not found');
    err.statusCode = 404;
    throw err;
  }

  if (hsnOverride && hsnOverride !== quote.process_flow?.hsn_sac) {
    const updatedFlow = { ...(quote.process_flow || {}), hsn_sac: hsnOverride };
    await quote.update({ process_flow: updatedFlow });
    quote.process_flow = updatedFlow;
  }

  const isExport = String(quote.process_flow?.quotation_format || 'DOMESTIC').toUpperCase() === 'EXPORT';
  const defaultHsn = hsnOverride || quote.process_flow?.hsn_sac || quote.hsn_code || (isExport ? '84099990' : '88073000');
  const docDate = quote.approved_at || quote.created_at || new Date();
  const dateStr = fmtDate(docDate);
  const shortDateStr = fmtShortDate(docDate);
  const quoteNo = quote.inquiry_code || quote.quote_code || String(quote.id);
  const poRef = quote.customer_po_no || quote.po_number || String(quote.id);
  const custName = quote.customer?.company_name || quote.company_name || quote.customer_name || 'Valued Customer';
  const custAddr = quote.customer?.address || quote.address || quote.customer?.billing_address || '—';
  const custGstin = quote.customer?.gst_number || quote.gst_number || '—';
  const gstStateCode = custGstin && custGstin.length >= 2 && /^\d{2}/.test(custGstin) ? custGstin.slice(0, 2) : '27';
  const custState = quote.customer?.state || (gstStateCode === '27' ? 'Maharashtra' : 'India');
  const isIntraState = gstStateCode === '27';

  const latestEst = Array.isArray(quote.estimations) && quote.estimations.length > 0
    ? [...quote.estimations].sort((a, b) => (b.revision_no || b.id || 0) - (a.revision_no || a.id || 0))[0]
    : null;

  const qty = Number(quote.quantity || latestEst?.quantity || 1);
  const breakdownItems = Array.isArray(latestEst?.cost_breakdown?.items) ? latestEst.cost_breakdown.items : [];

  let items = [];
  if (breakdownItems.length === 1) {
    const it = breakdownItems[0];
    const totalAmt = Number(
      latestEst?.quoted_price ||
      quote.quoted_price ||
      latestEst?.cost_breakdown?.summary?.final_quoted_total_inr ||
      latestEst?.cost_breakdown?.summary?.final_quoted_total_currency ||
      Number(it.line_total_inr ?? it.item_unit_rate_inr ?? 0) * qty
    );
    const rate = Number(latestEst?.unit_price || it.item_unit_rate_inr || (qty > 0 ? totalAmt / qty : totalAmt));
    items = [{
      description: it.part_name || quote.part_name || 'Precision Machined Component',
      partNo: it.drawing_no || it.part_number || quote.part_number || '',
      hsn: hsnOverride || quote.process_flow?.hsn_sac || it.hsn_sac || quote.hsn_code || defaultHsn,
      dueOn: quote.valid_until ? fmtShortDate(quote.valid_until) : shortDateStr,
      quantity: qty,
      rate,
      per: it.uom || 'NOS',
      discPct: it.discount_pct ? `${it.discount_pct}%` : '',
      amount: totalAmt,
    }];
  } else if (breakdownItems.length > 1) {
    items = breakdownItems.map((it) => {
      const perAsmQty = Number(it.qty_per_assembly || 1);
      const itemQty = perAsmQty * qty;
      const rate = Number(it.item_unit_rate_inr || latestEst?.unit_price || 0);
      const perAsmAmt = Number(it.line_total_inr ?? perAsmQty * rate);
      const amt = Number((perAsmAmt * qty).toFixed(2));
      return {
        description: it.part_name || quote.part_name || 'Precision Machined Component',
        partNo: it.drawing_no || it.part_number || '',
        hsn: hsnOverride || quote.process_flow?.hsn_sac || it.hsn_sac || quote.hsn_code || defaultHsn,
        dueOn: quote.valid_until ? fmtShortDate(quote.valid_until) : shortDateStr,
        quantity: itemQty,
        rate,
        per: it.uom || 'NOS',
        discPct: it.discount_pct ? `${it.discount_pct}%` : '',
        amount: amt,
      };
    });
  } else {
    const totalAmt = Number(
      latestEst?.quoted_price ||
      quote.quoted_price ||
      latestEst?.cost_breakdown?.summary?.final_quoted_total_currency ||
      latestEst?.total_estimated_cost ||
      0
    );
    const unitPrice = Number(latestEst?.unit_price || (qty > 0 ? totalAmt / qty : totalAmt));
    items = [{
      description: quote.part_name || 'Precision Machined Component',
      partNo: quote.part_number || '',
      hsn: hsnOverride || quote.process_flow?.hsn_sac || quote.hsn_code || defaultHsn,
      dueOn: quote.valid_until ? fmtShortDate(quote.valid_until) : shortDateStr,
      quantity: qty,
      rate: unitPrice,
      per: 'NOS',
      discPct: '',
      amount: totalAmt,
    }];
  }

  const subtotal = items.reduce((sum, it) => sum + Number(it.amount || 0), 0);
  const totalQty = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const cgst = !isExport && isIntraState ? Number((subtotal * 0.09).toFixed(2)) : 0;
  const sgst = !isExport && isIntraState ? Number((subtotal * 0.09).toFixed(2)) : 0;
  const igst = !isExport && !isIntraState ? Number((subtotal * 0.18).toFixed(2)) : 0;
  const rawTotal = subtotal + cgst + sgst + igst;
  const grandTotal = isExport ? Number(subtotal.toFixed(2)) : Math.round(rawTotal);
  const roundOff = isExport ? 0 : Number((grandTotal - rawTotal).toFixed(2));

  const buffer = await buildPdfBuffer((doc) => {
    renderTallyQuotationDoc(doc, {
      isExport,
      docTitle: isQuotation ? undefined : 'ORDER CONFIRMATION',
      docNoLabel: isQuotation ? undefined : 'Order Conf. No.',
      quoteNo,
      dateStr,
      shortDateStr,
      paymentTerms: quote.payment_terms || '',
      poRef,
      otherRef: quote.customer?.contact_person || '',
      country: quote.process_flow?.country || '',
      termsOfDelivery: isExport
        ? (quote.notes || '')
        : (quote.notes || 'NOTE: This is Order quantity actual qty will vary , refer Delivery note.'),
      custName,
      custAddr,
      custGstin,
      custState,
      gstStateCode,
      isIntraState,
      items,
      subtotal,
      totalQty,
      cgst,
      sgst,
      igst,
      roundOff,
      grandTotal,
    });
  });

  const prefix = isQuotation ? (isExport ? 'Export-Quotation' : 'Quotation') : 'Order-Confirmation';
  return { filename: `${prefix}-${quoteNo}.pdf`, buffer };
}

async function generateMergedQuotationsPdf(inquiryIds) {
  if (!Array.isArray(inquiryIds) || inquiryIds.length < 1) {
    const err = new Error('Please select at least one quotation');
    err.statusCode = 400;
    throw err;
  }

  const quotes = await Inquiry.findAll({
    where: { id: inquiryIds },
    include: [
      { model: Customer, as: 'customer' },
      { model: Estimation, as: 'estimations' },
    ],
  });

  if (!quotes.length) {
    const err = new Error('Selected quotations not found');
    err.statusCode = 404;
    throw err;
  }

  const byId = new Map(quotes.map((q) => [q.id, q]));
  const orderedQuotes = inquiryIds.map((id) => byId.get(id)).filter(Boolean);

  const getCustomerKey = (q) => {
    if (q.customer_id) return `id:${q.customer_id}`;
    return `name:${String(q.customer?.company_name || q.company_name || q.customer_name || '').trim().toLowerCase()}`;
  };

  const firstKey = getCustomerKey(orderedQuotes[0]);
  const hasMismatch = orderedQuotes.some((q) => getCustomerKey(q) !== firstKey);
  if (hasMismatch) {
    const err = new Error('Customers are different! Please select quotations of the same customer only.');
    err.statusCode = 400;
    throw err;
  }

  const lead = orderedQuotes[0];
  const isExport = String(lead.process_flow?.quotation_format || 'DOMESTIC').toUpperCase() === 'EXPORT';
  const docDate = lead.approved_at || lead.created_at || new Date();
  const dateStr = fmtDate(docDate);
  const shortDateStr = fmtShortDate(docDate);
  const quoteNos = orderedQuotes.map((q) => q.inquiry_code || q.quote_code || String(q.id)).join(', ');
  const poRef = orderedQuotes.map((q) => q.customer_po_no || q.po_number).filter(Boolean).join(', ') || '-';
  const custName = lead.customer?.company_name || lead.company_name || lead.customer_name || 'Valued Customer';
  const custAddr = lead.customer?.address || lead.address || lead.customer?.billing_address || '—';
  const custGstin = lead.customer?.gst_number || lead.gst_number || '—';
  const gstStateCode = custGstin && custGstin.length >= 2 && /^\d{2}/.test(custGstin) ? custGstin.slice(0, 2) : '27';
  const custState = lead.customer?.state || (gstStateCode === '27' ? 'Maharashtra' : 'India');
  const isIntraState = gstStateCode === '27';

  const items = [];
  for (const quote of orderedQuotes) {
    const qCode = quote.inquiry_code || quote.quote_code || `#${quote.id}`;
    const dueOn = quote.valid_until ? fmtShortDate(quote.valid_until) : shortDateStr;
    const latestEst = Array.isArray(quote.estimations) && quote.estimations.length > 0
      ? [...quote.estimations].sort((a, b) => (b.revision_no || b.id || 0) - (a.revision_no || a.id || 0))[0]
      : null;

    const qty = Number(latestEst?.quantity || quote.quantity || 1);
    const breakdownItems = Array.isArray(latestEst?.cost_breakdown?.items) ? latestEst.cost_breakdown.items : [];

    if (breakdownItems.length === 1) {
      const it = breakdownItems[0];
      const totalAmt = Number(
        latestEst?.quoted_price ||
        quote.quoted_price ||
        latestEst?.cost_breakdown?.summary?.final_quoted_total_inr ||
        latestEst?.cost_breakdown?.summary?.final_quoted_total_currency ||
        Number(it.line_total_inr ?? it.item_unit_rate_inr ?? 0) * qty
      );
      const rate = Number(latestEst?.unit_price || it.item_unit_rate_inr || (qty > 0 ? totalAmt / qty : totalAmt));
      items.push({
        description: `${it.part_name || quote.part_name || 'Precision Machined Component'} (${qCode})`,
        partNo: it.drawing_no || it.part_number || quote.part_number || '',
        hsn: quote.process_flow?.hsn_sac || it.hsn_sac || quote.hsn_code || (isExport ? '84099990' : '88073000'),
        dueOn,
        quantity: qty,
        rate,
        per: it.uom || 'NOS',
        discPct: it.discount_pct ? `${it.discount_pct}%` : '',
        amount: totalAmt,
      });
    } else if (breakdownItems.length > 1) {
      for (const it of breakdownItems) {
        const perAsmQty = Number(it.qty_per_assembly || 1);
        const itemQty = perAsmQty * qty;
        const rate = Number(it.item_unit_rate_inr || latestEst?.unit_price || 0);
        const perAsmAmt = Number(it.line_total_inr ?? perAsmQty * rate);
        const amt = Number((perAsmAmt * qty).toFixed(2));
        items.push({
          description: `${it.part_name || quote.part_name || 'Precision Machined Component'} (${qCode})`,
          partNo: it.drawing_no || it.part_number || '',
          hsn: quote.process_flow?.hsn_sac || it.hsn_sac || quote.hsn_code || (isExport ? '84099990' : '88073000'),
          dueOn,
          quantity: itemQty,
          rate,
          per: it.uom || 'NOS',
          discPct: it.discount_pct ? `${it.discount_pct}%` : '',
          amount: amt,
        });
      }
    } else {
      const totalAmt = Number(
        latestEst?.quoted_price ||
        quote.quoted_price ||
        latestEst?.cost_breakdown?.summary?.final_quoted_total_currency ||
        latestEst?.total_estimated_cost ||
        0
      );
      const unitPrice = Number(latestEst?.unit_price || (qty > 0 ? totalAmt / qty : totalAmt));
      items.push({
        description: `${quote.part_name || 'Precision Machined Component'} (${qCode})`,
        partNo: quote.part_number || '',
        hsn: quote.process_flow?.hsn_sac || quote.hsn_code || (isExport ? '84099990' : '88073000'),
        dueOn,
        quantity: qty,
        rate: unitPrice,
        per: 'NOS',
        discPct: '',
        amount: totalAmt,
      });
    }
  }

  const subtotal = items.reduce((sum, it) => sum + Number(it.amount || 0), 0);
  const totalQty = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const cgst = !isExport && isIntraState ? Number((subtotal * 0.09).toFixed(2)) : 0;
  const sgst = !isExport && isIntraState ? Number((subtotal * 0.09).toFixed(2)) : 0;
  const igst = !isExport && !isIntraState ? Number((subtotal * 0.18).toFixed(2)) : 0;
  const rawTotal = subtotal + cgst + sgst + igst;
  const grandTotal = isExport ? Number(subtotal.toFixed(2)) : Math.round(rawTotal);
  const roundOff = isExport ? 0 : Number((grandTotal - rawTotal).toFixed(2));

  const buffer = await buildPdfBuffer((doc) => {
    renderTallyQuotationDoc(doc, {
      isExport,
      quoteNo: quoteNos,
      dateStr,
      shortDateStr,
      paymentTerms: lead.payment_terms || '',
      poRef,
      otherRef: lead.customer?.contact_person || '',
      country: lead.process_flow?.country || '',
      termsOfDelivery: isExport
        ? (lead.notes || '')
        : (lead.notes || 'NOTE: This is Order quantity actual qty will vary , refer Delivery note.'),
      custName,
      custAddr,
      custGstin,
      custState,
      gstStateCode,
      isIntraState,
      items,
      subtotal,
      totalQty,
      cgst,
      sgst,
      igst,
      roundOff,
      grandTotal,
    });
  });

  return { filename: `Merged-${isExport ? 'Export-' : ''}Quotation-${orderedQuotes.length}.pdf`, buffer };
}

module.exports = {
  generateQuotationPdf,
  generateMergedQuotationsPdf,
  generateRouteCardPdf,
  generateJobWorkChallanPdf,
  generateQcCertificatePdf,
  generateDispatchPackPdf,
  generateInvoicePdf,
  generateMachineTimeReportPdf,
  generateMachineTimeSummaryPdf,
  generateCmmInspectionReportPdf,
  generatePdirReportPdf,
  generateOrderConfirmationPdf,
};
