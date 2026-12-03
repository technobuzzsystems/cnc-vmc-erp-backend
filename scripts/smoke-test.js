/**
 * End-to-End 11-Stage CNC & VMC Manufacturing ERP API Smoke Test
 * Covers Optional Heat Treat (In/Out), Optional Rusting (In/Out), Optional Coating (In/Out),
 * Auto-Skip Flow, Stage-Gate Locks, Rework/Scrap, Billing, Traceability & All Server-Side PDFs.
 */
const assert = require('assert');

const BASE_URL = process.env.SMOKE_TEST_URL || 'http://localhost:3000';

async function api(method, path, { token, body, expectStatus, raw = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (expectStatus && res.status !== expectStatus) {
    const errText = await res.text();
    throw new Error(`${method} ${path} expected ${expectStatus}, got ${res.status}: ${errText}`);
  }

  if (raw) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, buffer: buf, contentType: res.headers.get('content-type') };
  }

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  if (!expectStatus && res.status >= 400) {
    throw new Error(`${method} ${path} failed (${res.status}): ${JSON.stringify(json)}`);
  }
  return { status: res.status, data: json };
}

async function run() {
  console.log(`\n=== Running CNC & VMC 11-Stage Smoke Test against ${BASE_URL} ===\n`);

  // 0. Health & Login
  const health = await api('GET', '/');
  assert.strictEqual(health.data.status, 'online');
  console.log('✓ Health check passed');

  const login = await api('POST', '/api/auth/login', {
    body: { username: process.env.ADMIN_USER || 'admin', password: process.env.ADMIN_PASS || 'admin123' },
  });
  const token = login.data.accessToken || login.data.token;
  assert(token, 'Missing JWT access token');
  console.log('✓ Admin login passed');

  // 1. Fetch Masters
  const customersRes = await api('GET', '/api/customers', { token });
  const customerId = customersRes.data.customers[0]?.id;
  assert(customerId, 'Expected at least 1 seeded customer');

  const vendorsRes = await api('GET', '/api/vendors', { token });
  const vendorId = (vendorsRes.data.vendors || vendorsRes.data.data || [])[0]?.id || null;

  const machinesRes = await api('GET', '/api/machines', { token });
  const cncMachine = machinesRes.data.machines.find((m) => m.type === 'CNC');
  const vmcMachine = machinesRes.data.machines.find((m) => m.type === 'VMC');
  assert(cncMachine && vmcMachine, 'Expected seeded CNC/VMC machines');

  const rmStockRes = await api('GET', '/api/rm-inventory', { token });
  const rmStock = rmStockRes.data.data[0];
  assert(rmStock, 'Expected seeded Raw Material Stock');
  console.log(`✓ Masters verified (Customer #${customerId}, RM Stock Heat: ${rmStock.heat_number})`);

  // 2. Stage 1: Quotation & Cost Sheet (with Heat Treat + Rusting + Coating)
  const inq = await api('POST', '/api/inquiries', {
    token,
    body: {
      customer_id: customerId,
      part_name: 'Precision Gear Housing',
      part_number: 'PGH-2026-01',
      material_grade: 'EN24',
      quantity: 10,
      notes: 'Smoke test with HT + Rusting + Coating IN/OUT',
    },
  });
  const inquiryId = inq.data.id;
  const est = await api('POST', '/api/inquiries/estimations', {
    token,
    body: {
      inquiry_id: inquiryId,
      quantity: 10,
      rm_weight_kg: 30,
      rm_rate_per_kg: 145,
      heat_treatment_cost: 2500,
      rusting_cost: 900,
      cnc_hours: 6,
      cnc_rate: 850,
      vmc_hours: 5,
      vmc_rate: 1200,
      coating_cost: 1800,
      marking_cost: 500,
      profit_margin_pct: 25,
    },
  });
  assert(est.data.estimation.quoted_price > 0, 'Quoted price must be > 0');
  await api('PATCH', `/api/inquiries/${inquiryId}/approve`, { token });
  console.log(`✓ Stage 1: Quote ${inq.data.inquiry_code} estimated (Rs. ${est.data.estimation.quoted_price}) & approved`);

  // 3. Convert Quote -> Route Card with ALL 3 optional stages enabled
  const conv = await api('POST', `/api/inquiries/${inquiryId}/convert-to-route-card`, {
    token,
    body: {
      customer_po_no: `PO-SMOKE-${Date.now().toString().slice(-4)}`,
      priority: 'High',
      heat_treatment_required: true,
      heat_treatment_mode: 'VENDOR',
      heat_treatment_vendor_id: vendorId,
      rusting_required: true,
      rusting_type: 'Anti-Rust Oil Dip',
      rusting_mode: 'IN_HOUSE',
      rusting_department: 'Anti-Rust Tank #1',
      coating_required: true,
      coating_type: 'Black Oxide',
      coating_mode: 'VENDOR',
      coating_vendor_id: vendorId,
      marking_type: 'Laser Marking',
    },
  });
  const rc = conv.data.routeCard;
  const rcId = rc.id;
  assert.strictEqual(rc.current_stage, 'RM_QC');
  assert.strictEqual(rc.heat_treatment_required, true);
  assert.strictEqual(rc.rusting_required, true);
  assert.strictEqual(rc.coating_required, true);
  console.log(`✓ Stage 1/2: Converted to Route Card ${rc.route_card_no} (HT=Vendor, Rusting=In-House, Coating=Vendor)`);

  // 4. Negative Test: Stage-Gate Lock (CNC blocked before RM QC)
  await api('POST', `/api/route-cards/${rcId}/operations/start`, {
    token,
    body: { stage: 'CNC_QC', machine_id: cncMachine.id },
    expectStatus: 400,
  });
  console.log('✓ Stage-Gate Lock verified: CNC blocked before RM QC');

  // 5. Stage 2: RM Issue -> Fail/Return Loop -> Re-issue -> RM QC PASS
  await api('POST', `/api/route-cards/${rcId}/rm-issue`, {
    token,
    body: { rm_stock_id: rmStock.id, rm_issued_qty: 10 },
  });
  const rmFail = await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: { qc_gate: 'RM_QC', decision: 'FAIL', defect_reason: 'Surface crack' },
  });
  assert.strictEqual(rmFail.data.data.status, 'RM_HOLD_RETURN');

  await api('POST', `/api/route-cards/${rcId}/rm-return`, {
    token,
    body: { restock_to_store: true, reason: 'Returned failed bar' },
  });
  await api('POST', `/api/route-cards/${rcId}/rm-issue`, {
    token,
    body: { rm_stock_id: rmStock.id, rm_issued_qty: 10 },
  });
  const rmPass = await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: { qc_gate: 'RM_QC', decision: 'PASS' },
  });
  assert.strictEqual(rmPass.data.data.current_stage, 'HEAT_TREATMENT');
  console.log('✓ Stage 2: RM Issue + Fail/Return + RM QC PASS -> HEAT_TREATMENT');

  // 6. Stage 3: Heat Treatment OUT -> IN (verify IN before OUT blocked)
  await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'HEAT_TREAT_IN', heat_treatment_in_qty: 10 },
    expectStatus: 400,
  });
  console.log('✓ Heat Treatment IN-before-OUT Lock verified');

  const htOut1 = await api('POST', `/api/route-cards/${rcId}/process-movements`, {
    token,
    body: {
      process_type: 'HEAT_TREATMENT',
      direction: 'OUT',
      mode: 'VENDOR',
      vendor_id: vendorId,
      quantity: 6,
      remarks: 'Batch 1 sent for 54 HRC',
    },
  });
  assert.strictEqual(htOut1.data.data.heat_treatment_out_qty, 6);

  const htOut2 = await api('POST', `/api/route-cards/${rcId}/process-movements`, {
    token,
    body: {
      process_type: 'HEAT_TREATMENT',
      direction: 'OUT',
      mode: 'VENDOR',
      vendor_id: vendorId,
      quantity: 4,
      remarks: 'Batch 2 sent for 54 HRC',
    },
  });
  assert.strictEqual(htOut2.data.data.heat_treatment_out_qty, 10);

  // Partial IN (7 pcs returned, 3 pcs still outside -> stays at HEAT_TREATMENT)
  const htInPartial = await api('POST', `/api/route-cards/${rcId}/process-movements`, {
    token,
    body: {
      process_type: 'HEAT_TREATMENT',
      direction: 'IN',
      quantity: 7,
      test_cert_or_batch_no: 'HTC-9001A',
      cost: 1680,
      complete_stage: false,
    },
  });
  assert.strictEqual(htInPartial.data.data.current_stage, 'HEAT_TREATMENT', 'Partial IN must keep stage at HEAT_TREATMENT while 3 pcs are still outside');

  // Verify central Process IN/OUT Register shows 3 pcs pending outside!
  const regCheck = await api('GET', '/api/route-cards/process-movements?process_type=HEAT_TREATMENT&only_pending=true', { token });
  const pendingRow = regCheck.data.data.outside_balances.find((b) => b.route_card_id === rcId);
  assert(pendingRow && pendingRow.pending_outside_qty === 3, 'Central register must report 3 pcs pending outside at Heat Treatment');

  // Final IN (remaining 3 pcs returned -> auto-completes HEAT_TREATMENT -> RUSTING)
  const htIn = await api('POST', `/api/route-cards/${rcId}/process-movements`, {
    token,
    body: {
      process_type: 'HEAT_TREATMENT',
      direction: 'IN',
      quantity: 3,
      test_cert_or_batch_no: 'HTC-9001B',
      cost: 720,
      complete_stage: true,
    },
  });
  assert.strictEqual(htIn.data.data.heat_treatment_status, 'COMPLETED');
  assert.strictEqual(htIn.data.data.current_stage, 'RUSTING');
  console.log('✓ Stage 3: Partial OUT (6+4=10) -> Partial IN (7, 3 pending verified in Central Register) -> Final IN (3) -> RUSTING');

  // 7. Stage 4: Rusting In-House OUT -> IN (verify IN before OUT blocked)
  await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'RUSTING_IN', rusting_in_qty: 10 },
    expectStatus: 400,
  });
  console.log('✓ Rusting IN-before-OUT Lock verified');

  const rustOut = await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'RUSTING_OUT', rusting_mode: 'IN_HOUSE', rusting_type: 'Anti-Rust Oil Dip', rusting_department: 'Anti-Rust Tank #1', rusting_out_qty: 10 },
  });
  assert.strictEqual(rustOut.data.data.rusting_status, 'OUT_SENT');
  assert.strictEqual(rustOut.data.data.rusting_out_qty, 10);

  const rustIn = await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'RUSTING_IN', rusting_in_qty: 10, rusting_cost: 850, rusting_in_remarks: 'Clean anti-rust finish' },
  });
  assert.strictEqual(rustIn.data.data.rusting_status, 'COMPLETED');
  assert.strictEqual(rustIn.data.data.current_stage, 'CNC_QC');
  console.log('✓ Stage 4: Rusting In-House OUT (10) -> IN (10) -> CNC_QC');

  // 8. Stage 5: CNC + Rework + 1 Scrap + Pass
  const cnc1 = await api('POST', `/api/route-cards/${rcId}/operations/start`, {
    token,
    body: { stage: 'CNC_QC', machine_id: cncMachine.id, program_no: 'O1024', input_qty: 10 },
  });
  await api('POST', `/api/route-cards/${rcId}/operations/${cnc1.data.data.operation_id}/complete`, {
    token,
    body: { run_time_mins: 300, output_qty: 10 },
  });
  await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: { qc_gate: 'CNC_QC', decision: 'REWORK', rework_qty: 2, defect_reason: 'Bore oversize' },
  });
  const cnc2 = await api('POST', `/api/route-cards/${rcId}/operations/start`, {
    token,
    body: { stage: 'CNC_QC', machine_id: cncMachine.id, program_no: 'O1024-RW', input_qty: 2 },
  });
  await api('POST', `/api/route-cards/${rcId}/operations/${cnc2.data.data.operation_id}/complete`, {
    token,
    body: { run_time_mins: 45, output_qty: 2 },
  });
  const cncPass = await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: { qc_gate: 'CNC_QC', decision: 'PASS', inspected_qty: 10, passed_qty: 9, rejected_qty: 1, defect_reason: '1 pc chipped' },
  });
  assert.strictEqual(cncPass.data.data.current_stage, 'VMC_QC');
  assert.strictEqual(cncPass.data.data.good_qty, 9);
  console.log('✓ Stage 5: CNC + Rework + 1 Scrap + Pass (9 good) -> VMC_QC');

  // 9. Stage 6: VMC + Pass
  const vmc1 = await api('POST', `/api/route-cards/${rcId}/operations/start`, {
    token,
    body: { stage: 'VMC_QC', machine_id: vmcMachine.id, program_no: 'V5010', input_qty: 9 },
  });
  await api('POST', `/api/route-cards/${rcId}/operations/${vmc1.data.data.operation_id}/complete`, {
    token,
    body: { run_time_mins: 240, output_qty: 9 },
  });
  const vmcPass = await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: { qc_gate: 'VMC_QC', decision: 'PASS', inspected_qty: 9, passed_qty: 9 },
  });
  assert.strictEqual(vmcPass.data.data.current_stage, 'COATING');
  console.log('✓ Stage 6: VMC + VMC QC PASS -> COATING');

  // 10. Stage 7: Coating OUT -> IN (verify IN before OUT blocked)
  await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'COATING_IN', coating_in_qty: 9 },
    expectStatus: 400,
  });
  console.log('✓ Coating IN-before-OUT Lock verified');

  const coatOut = await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'COATING_OUT', coating_type: 'Black Oxide', coating_mode: 'VENDOR', coating_vendor_id: vendorId, coating_out_qty: 9 },
  });
  assert.strictEqual(coatOut.data.data.coating_status, 'OUT_SENT');

  const coatIn = await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'COATING_IN', coating_batch_no: 'CB-77', coating_in_qty: 9, coating_cost: 1750 },
  });
  assert.strictEqual(coatIn.data.data.current_stage, 'FINAL_INSPECTION');
  console.log('✓ Stage 7: Coating Outsourced OUT (9) -> IN (9) -> FINAL_INSPECTION');

  // 11. Stage 8, 9, 10: Final Inspection -> Marking -> Invoice & Dispatch
  const finalQc = await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: { qc_gate: 'FINAL_INSPECTION', decision: 'PASS', inspected_qty: 9, passed_qty: 9 },
  });
  assert.strictEqual(finalQc.data.data.current_stage, 'MARKING');

  const markDone = await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'COMPLETE_MARKING', marking_type: 'Laser Marking', marking_cost: 450 },
  });
  assert.strictEqual(markDone.data.data.current_stage, 'DISPATCH_BILLING');

  const inv = await api('POST', '/api/invoices', {
    token,
    body: { route_card_id: rcId, customer_id: customerId, invoice_type: 'Tax Invoice', tax_rate_pct: 18 },
  });
  const invoiceId = inv.data.id;
  await api('POST', '/api/payments', {
    token,
    body: { invoice_id: invoiceId, customer_id: customerId, amount: inv.data.total_amount, payment_mode: 'Bank Transfer', reference_no: 'UTR-SMOKE-02' },
  });
  const dispatched = await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'DISPATCH_AND_COMPLETE', invoice_id: invoiceId, invoice_no: inv.data.invoice_number, transporter_name: 'FastTrack', vehicle_no: 'MH12AB4567' },
  });
  assert.strictEqual(dispatched.data.data.status, 'COMPLETED');
  console.log('✓ Stages 8-10: Final QC -> Marking -> GST Invoice Paid -> Dispatched & COMPLETED');

  // 12. Test Optional Auto-Skip Flow (HT=false, Rusting=false, Coating=false)
  const skipRc = await api('POST', '/api/route-cards', {
    token,
    body: {
      customer_id: customerId,
      part_name: 'Plain CNC Bush (No HT / No Rusting / No Coating)',
      material_grade: 'SS304',
      quantity: 5,
      heat_treatment_required: false,
      rusting_required: false,
      coating_required: false,
      release_immediately: true,
    },
  });
  const skipId = skipRc.data.data.id;
  await api('POST', `/api/route-cards/${skipId}/rm-issue`, { token, body: { rm_stock_id: rmStock.id, rm_issued_qty: 5 } });
  const skipRmPass = await api('POST', `/api/route-cards/${skipId}/qc-gate`, { token, body: { qc_gate: 'RM_QC', decision: 'PASS' } });
  assert.strictEqual(skipRmPass.data.data.current_stage, 'CNC_QC', 'Should auto-skip both Heat Treatment and Rusting straight to CNC_QC');

  await api('POST', `/api/route-cards/${skipId}/stage-action`, { token, body: { action: 'COMPLETE_CNC', machine_id: cncMachine.id, run_time_mins: 60, output_qty: 5 } });
  await api('POST', `/api/route-cards/${skipId}/qc-gate`, { token, body: { qc_gate: 'CNC_QC', decision: 'PASS', inspected_qty: 5, passed_qty: 5 } });
  await api('POST', `/api/route-cards/${skipId}/stage-action`, { token, body: { action: 'COMPLETE_VMC', machine_id: vmcMachine.id, run_time_mins: 60, output_qty: 5 } });
  const skipVmcPass = await api('POST', `/api/route-cards/${skipId}/qc-gate`, { token, body: { qc_gate: 'VMC_QC', decision: 'PASS', inspected_qty: 5, passed_qty: 5 } });
  assert.strictEqual(skipVmcPass.data.data.current_stage, 'FINAL_INSPECTION', 'Should auto-skip Coating straight to FINAL_INSPECTION');
  console.log('✓ Optional Auto-Skip Flow verified: RM_QC PASS -> CNC_QC (skipped HT & Rusting), VMC_QC PASS -> FINAL_INSPECTION (skipped Coating)');

  // 13. Management APIs & All 8 Server-Side PDFs (incl. HT, Rusting, Coating Challan/Slip PDFs)
  const trace = await api('GET', `/api/route-cards/${rcId}/traceability`, { token });
  assert.strictEqual(trace.data.data.heat_treatment.out_qty, 10);
  assert.strictEqual(trace.data.data.rusting.out_qty, 10);
  assert.strictEqual(trace.data.data.coating.out_qty, 9);

  const pdfPaths = [
    `/api/pdf/quotation/${inquiryId}`,
    `/api/pdf/route-card/${rcId}`,
    `/api/pdf/job-work-challan/${rcId}?type=heat_treatment`,
    `/api/pdf/job-work-challan/${rcId}?type=rusting`,
    `/api/pdf/job-work-challan/${rcId}?type=coating`,
    `/api/pdf/qc-certificate/${rcId}`,
    `/api/pdf/dispatch/${rcId}`,
    `/api/pdf/invoice/${invoiceId}`,
  ];
  for (const p of pdfPaths) {
    const pdfRes = await api('GET', p, { token, raw: true });
    assert.strictEqual(pdfRes.status, 200, `PDF ${p} failed`);
    assert(pdfRes.buffer.slice(0, 5).toString() === '%PDF-', `PDF ${p} did not return valid PDF header`);
  }
  console.log(`✓ All ${pdfPaths.length} Server-Side PDF generators (incl. HT, Rusting & Coating Slips/Challans) returned valid PDFs!`);
  console.log('\n=== ALL CNC & VMC OPTIONAL STAGE + IN/OUT SMOKE TESTS PASSED! ===\n');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n✗ SMOKE TEST FAILED:', err.message);
    process.exit(1);
  });
