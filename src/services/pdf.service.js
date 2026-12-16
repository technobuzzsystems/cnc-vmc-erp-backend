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
  doc.rect(40, 32, 515, 68).fill('#1e293b');

  // Left: Company Branding (strict width 280 so it never collides with right column)
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(13.5)
    .text(brand.name, 52, 42, { width: 280, lineBreak: false, ellipsis: true });
  doc.font('Helvetica').fontSize(8).fillColor('#cbd5e1')
    .text(`${brand.address} | GSTIN: ${brand.gstin}`, 52, 62, { width: 280, ellipsis: true })
    .text(`Phone: ${brand.phone} | Email: ${brand.email}`, 52, 75, { width: 280, ellipsis: true });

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
  const breakdown = latestEst.cost_breakdown || null;
  const items = Array.isArray(breakdown?.items) ? breakdown.items : [];
  const isAssembly = (breakdown?.quote_type || inquiry.quote_type) === 'ASSEMBLY' || items.length > 1;
  const currency = breakdown?.currency || latestEst.currency || 'INR';
  const exchangeRate = Number(breakdown?.exchange_rate || latestEst.exchange_rate || 1) || 1;
  const isForeign = currency !== 'INR' && exchangeRate > 0;
  const customerName = inquiry.customer?.company_name || inquiry.company_name || inquiry.customer_name || 'Valued Customer';
  const qty = Number(latestEst.quantity || inquiry.quantity || 1);

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(
      doc,
      isAssembly ? 'ASSEMBLY QUOTATION' : 'QUOTATION',
      `${inquiry.inquiry_code} (Rev ${inquiry.revision_no || 1})`,
      inquiry.created_at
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
      const rmBasis =
        it.rm_mode === 'DIRECT'
          ? 'Direct Raw Material Entry'
          : `${it.raw_weight_kg || 0} kg @ ${fmtMoney(it.rm_rate_per_kg)}/kg${Number(it.scrap_weight_kg || 0) > 0 ? ` - Scrap ${it.scrap_weight_kg} kg @ ${fmtMoney(it.scrap_rate_per_kg)}` : ''}`;
      costRows.push(['Raw Material (Net)', rmBasis, fmtMoney(it.net_rm_cost || 0)]);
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
    // 1. TOP BRANDING HEADER (NO LOGO BOX) + RIGHT BORDERED DOCUMENT BOX
    // -----------------------------------------------------------------------
    let y = 26;

    // Company Identity aligned cleanly at left margin (no logo)
    const brandX = L;
    const companyUpper = brand.name.toUpperCase();
    const companyFontSize = companyUpper.length > 36 ? 12.5 : 14.5;
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(companyFontSize)
      .text(companyUpper, brandX, y + 3, { width: 365, lineBreak: false, ellipsis: true });
    doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(8.5)
      .text('PRECISION CNC & VMC MANUFACTURING', brandX, y + 20, { width: 365, lineBreak: false });
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
      .text(`Factory/Office: ${brand.address}`, brandX, y + 33, { width: 365, ellipsis: true })
      .text(`E-Mail: ${brand.email}  •  GSTIN: ${brand.gstin}`, brandX, y + 44, { width: 365, ellipsis: true })
      .text(`Phone: ${brand.phone}  •  State: Maharashtra, Code: 27`, brandX, y + 54, { width: 365, ellipsis: true });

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

    const processRows = [
      ['Job Qty. (Ordered / Good)', `${plain.quantity || 0}`, `${plain.good_qty || 0}`, `Rework: ${plain.rework_qty || 0}  •  Rejected: ${plain.rejected_qty || 0}`],
      [`Heat Treatment  [${plain.heat_treatment_required ? 'Y' : 'N'}]`, plain.heat_treatment_required ? `${plain.heat_treatment_out_qty || plain.quantity}` : '0', plain.heat_treatment_required ? `${plain.heat_treatment_in_qty || 0}` : '—', htRemark],
      [`Rusting Process  [${plain.rusting_required ? 'Y' : 'N'}]`, plain.rusting_required ? `${plain.rusting_out_qty || plain.quantity}` : '0', plain.rusting_required ? `${plain.rusting_in_qty || 0}` : '—', rustRemark],
      [`CNC Machining + QC  [${plain.cnc_required === false ? 'N' : 'Y'}]`, plain.cnc_required === false ? '0' : `${plain.quantity || 0}`, plain.cnc_required === false ? '—' : `${plain.cnc_output_qty || 0}`, plain.cnc_required === false ? 'Skipped' : `${plain.cnc_status || 'PENDING'} • ${plain.cnc_run_time_mins || 0}m • QC: ${plain.cnc_qc_status || 'PENDING'}`],
      [`VMC Machining + QC  [${plain.vmc_required === false ? 'N' : 'Y'}]`, plain.vmc_required === false ? '0' : `${plain.cnc_output_qty || plain.good_qty || 0}`, plain.vmc_required === false ? '—' : `${plain.vmc_output_qty || 0}`, plain.vmc_required === false ? 'Skipped' : `${plain.vmc_status || 'PENDING'} • ${plain.vmc_run_time_mins || 0}m • QC: ${plain.vmc_qc_status || 'PENDING'}`],
      [`Surface Coating  [${plain.coating_required ? 'Y' : 'N'}]`, plain.coating_required ? `${plain.coating_out_qty || plain.good_qty}` : '0', plain.coating_required ? `${plain.coating_in_qty || plain.coating_completed_qty || 0}` : '—', coatRemark],
      ['Part Marking & Traceability', `${plain.good_qty || 0}`, `${plain.marking_completed_qty || 0}`, markRemark],
    ];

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
    ? mode === 'IN_HOUSE' ? 'COATING IN-HOUSE SLIP' : 'COATING JOB-WORK CHALLAN'
    : isRusting
    ? mode === 'IN_HOUSE' ? 'RUSTING IN-HOUSE SLIP' : 'RUSTING JOB-WORK CHALLAN'
    : mode === 'IN_HOUSE' ? 'HEAT TREAT IN-HOUSE SLIP' : 'HEAT TREAT CHALLAN';

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(doc, title, challanNo, sentAt);

    drawSectionTitle(doc, 'Movement (IN / OUT) & Party Details');
    drawKeyValueGrid(doc, [
      ['Process Mode', mode === 'IN_HOUSE' ? 'IN-HOUSE DEPARTMENT' : 'OUTSOURCED VENDOR'],
      ['Vendor / Dept', vendor?.vendor_name || dept || (mode === 'IN_HOUSE' ? 'In-House Shop' : 'Outsourced Vendor')],
      ['Vendor GSTIN', vendor?.gst_number || '—'],
      ['Contact', vendor?.contact_person || vendor?.mobile || '—'],
      ['Job Card No', plain.route_card_no],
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
        .map((s) => [s.step_order, s.process_name, `${s.qty || plain.good_qty || 0} Pcs`, s.temperature_c || '—', s.status]);
      drawSimpleTable(doc, ['Step', 'Sub-Process', 'Qty', 'Temp (°C)', 'Status'], rows, [45, 175, 85, 100, 110]);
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
// 4. Stage 8: Final Inspection & QC Traceability Certificate PDF
// ---------------------------------------------------------------------------
async function generateQcCertificatePdf(routeCardId) {
  const trace = await routeCardService.getTraceability(routeCardId);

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
// 5. Stage 10: Packing List, Delivery Challan & Gate Pass PDF
// ---------------------------------------------------------------------------
async function generateDispatchPackPdf(routeCardId) {
  const card = await routeCardService.getRouteCardById(routeCardId);
  const plain = card.get({ plain: true });

  const buffer = await buildPdfBuffer((doc) => {
    drawHeader(
      doc,
      'DELIVERY CHALLAN / PACKING',
      plain.challan_no || `DC-${plain.route_card_no}`,
      plain.dispatched_at || new Date()
    );

    drawSectionTitle(doc, 'Dispatch & Transport Reference');
    drawKeyValueGrid(doc, [
      ['Customer', plain.customer?.company_name || plain.customer_name],
      ['Delivery Address', plain.customer?.address || '—'],
      ['Customer PO No', plain.customer_po_no || '—'],
      ['Job Card No', plain.route_card_no],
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

  const operatorName = latestOp?.operator_name || latestQc?.inspector_name || 'Operator';
  const machineLabel = latestOp?.machine ? `${latestOp.machine.machine_code} (${latestOp.machine.machine_name})` : normStage === 'VMC_QC' ? 'VMC Machine' : 'CNC Machine';

  // Build inspection characteristics rows from QC notes/measurements or machine run parameters
  const rows = [];
  if (stageOps.length > 0) {
    stageOps.forEach((op, idx) => {
      const durSec = getOpDurationSeconds(op);
      const mins = (durSec / 60).toFixed(2);
      rows.push([
        `${String(idx + 1).padStart(2, '0')}_${op.stage === 'VMC_QC' ? 'VMC' : 'CNC'} Run #${idx + 1} (${op.machine?.machine_code || 'M/C'})`,
        'T',
        `${mins}m`,
        `${op.qty_completed ?? card.good_qty} Pcs`,
        '+0.00',
        '0.00',
        fmtSimpleDuration(durSec),
        op.status === 'COMPLETED' ? '|--●--|' : '|-->|',
      ]);
    });
  }
  if (stageQc.length > 0) {
    stageQc.forEach((qc, idx) => {
      rows.push([
        `QC_${idx + 1} (${qc.qc_gate} - ${qc.decision})`,
        'QC',
        String(qc.qty_accepted ?? card.good_qty),
        String(qc.qty_inspected ?? card.quantity),
        '+0',
        String(qc.qty_rejected || 0),
        String((qc.qty_accepted ?? card.good_qty) - (qc.qty_inspected ?? card.quantity)),
        qc.decision === 'PASS' ? '|--●--|' : '|<--|',
      ]);
    });
  }
  if (rows.length === 0) {
    rows.push([
      `01_${normStage === 'VMC_QC' ? 'VMC' : 'CNC'} Machining`,
      'D',
      String(card.good_qty || 0),
      String(card.quantity || 0),
      '+0.0500',
      '0.0500',
      '0.0000',
      '|--●--|',
    ]);
  }

  const totalChars = rows.length;
  const inTol = stageQc.length > 0 ? stageQc.filter((q) => q.decision === 'PASS').length || totalChars : totalChars;
  const outTol = Math.max(0, totalChars - inTol);

  const buffer = await buildPdfBuffer((doc) => {
    // Top Header Box (CMM Inspection Report style)
    const startX = 40;
    const width = 515;
    doc.rect(startX, 36, width, 118).lineWidth(1).stroke('#1e293b');

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0f172a').text('ULTRAMODE ENGINEERING', startX, 46, { width, align: 'center' });
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(`${normStage === 'VMC_QC' ? 'VMC' : 'CNC'} CMM / Machine Inspection Report`, startX, 63, { width, align: 'center' });

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('Plan Name', startX + 12, 82);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a').text(`${card.part_name || '—'} . ${card.route_card_no}`, startX + 12, 93);

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('Date', startX + 350, 82);
    doc.font('Helvetica').fontSize(9).fillColor('#0f172a').text(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }), startX + 350, 93);

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('Drawing No.', startX + 12, 112);
    doc.font('Helvetica').fontSize(9).fillColor('#0f172a').text(card.part_number || card.route_card_no, startX + 12, 123);

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('Customer', startX + 190, 112);
    doc.font('Helvetica').fontSize(9).fillColor('#0f172a').text(card.customer?.company_name || card.customer_name || '—', startX + 190, 123);

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('Operator / Machine', startX + 350, 112);
    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a').text(`${operatorName} • ${machineLabel}`, startX + 350, 123, { width: 155 });

    // Overall Result Box
    doc.y = 166;
    doc.rect(startX, 166, width, 74).lineWidth(0.7).stroke('#94a3b8');
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a').text('Overall Result', startX + 12, 174);
    doc.font('Helvetica').fontSize(8.5).fillColor('#334155');
    doc.text(`All Characteristics: ${totalChars}`, startX + 12, 190);
    doc.text(`..In Tolerance: ${inTol}`, startX + 12, 203);
    doc.text(`..Out of Tolerance: ${outTol}`, startX + 12, 216);
    const cardStarted = normStage === 'VMC_QC' ? card.vmc_started_at : card.cnc_started_at;
    const cardEnded = normStage === 'VMC_QC' ? card.vmc_completed_at : card.cnc_completed_at;
    const startVal = latestOp?.started_at || cardStarted;
    const endVal = latestOp?.ended_at || cardEnded;
    const totalRunSec = stageOps.length > 0
      ? stageOps.reduce((s, o) => s + getOpDurationSeconds(o), 0)
      : startVal && endVal
        ? Math.max(0, Math.floor((new Date(endVal).getTime() - new Date(startVal).getTime()) / 1000))
        : 0;
    doc.text(`Start Time: ${fmtDateTime(startVal)}`, startX + 250, 190);
    doc.text(`End Time: ${fmtDateTime(endVal)}`, startX + 250, 203);
    doc.text(`Total Run Time: ${fmtSimpleDuration(totalRunSec)}`, startX + 250, 216);

    let y = 254;
    const cols = [
      { label: 'Name', w: 155 },
      { label: 'ID', w: 32 },
      { label: 'Actual', w: 55 },
      { label: 'Nominal', w: 55 },
      { label: 'pos Tol', w: 50 },
      { label: 'neg Tol', w: 50 },
      { label: 'Diff', w: 58 },
      { label: '<--|-->', w: 60 },
    ];
    let x = startX;
    doc.rect(startX, y, width, 20).fill('#f1f5f9').stroke('#cbd5e1');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a');
    for (const c of cols) {
      doc.text(c.label, x + 4, y + 6, { width: c.w - 8, align: 'left' });
      x += c.w;
    }
    y += 20;

    doc.font('Helvetica').fontSize(8).fillColor('#1e293b');
    for (const r of rows) {
      doc.rect(startX, y, width, 18).stroke('#e2e8f0');
      x = startX;
      for (let ci = 0; ci < cols.length; ci++) {
        doc.text(String(r[ci] ?? ''), x + 4, y + 5, { width: cols[ci].w - 8, align: 'left' });
        x += cols[ci].w;
      }
      y += 18;
    }

    drawFooter(doc, `ULTRAMODE ENGINEERING • CMM Inspection Report (${card.route_card_no})`);
  });

  return { filename: `CMM-Report-${card.route_card_no}-${normStage}.pdf`, buffer };
}

module.exports = {
  generateQuotationPdf,
  generateRouteCardPdf,
  generateJobWorkChallanPdf,
  generateQcCertificatePdf,
  generateDispatchPackPdf,
  generateInvoicePdf,
  generateMachineTimeReportPdf,
  generateMachineTimeSummaryPdf,
  generateCmmInspectionReportPdf,
};
