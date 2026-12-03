/**
 * End-to-End 11-Stage CNC & VMC Manufacturing ERP API Smoke Test
 * Run against a running backend server: `npm test` (or `node scripts/smoke-test.js`)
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

  // 1. Fetch Masters (Customers, Machines, RM Stock)
  const customersRes = await api('GET', '/api/customers', { token });
  const customerId = customersRes.data.customers[0]?.id;
  assert(customerId, 'Expected at least 1 seeded customer');

  const machinesRes = await api('GET', '/api/machines', { token });
  const roughMachine = machinesRes.data.machines.find((m) => m.type === 'Roughing');
  const cncMachine = machinesRes.data.machines.find((m) => m.type === 'CNC');
  const vmcMachine = machinesRes.data.machines.find((m) => m.type === 'VMC');
  assert(roughMachine && cncMachine && vmcMachine, 'Expected seeded Roughing/CNC/VMC machines');

  const rmStockRes = await api('GET', '/api/rm-inventory', { token });
  const rmStock = rmStockRes.data.data[0];
  assert(rmStock, 'Expected seeded Raw Material Stock');
  console.log(`✓ Masters verified (Customer #${customerId}, RM Stock Heat: ${rmStock.heat_number})`);

  // 2. Stage 1: Create Quotation & Estimate Cost
  const inq = await api('POST', '/api/inquiries', {
    token,
    body: {
      customer_id: customerId,
      part_name: 'Precision Gear Housing',
      part_number: 'PGH-2026-01',
      material_grade: 'EN24',
      quantity: 10,
      notes: 'Smoke test CNC/VMC part',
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
      roughing_hours: 3,
      roughing_rate: 450,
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

  // 3. Stage 2: 1-Click Convert Quote -> Customer PO & 11-Stage Route Card
  const conv = await api('POST', `/api/inquiries/${inquiryId}/convert-to-route-card`, {
    token,
    body: {
      customer_po_no: `PO-SMOKE-${Date.now().toString().slice(-4)}`,
      priority: 'High',
      heat_treatment_required: true,
      coating_type: 'Black Oxide',
      marking_type: 'Laser Marking',
    },
  });
  const rc = conv.data.routeCard;
  const rcId = rc.id;
  assert.strictEqual(rc.current_stage, 'RM_QC');
  assert.strictEqual(rc.heatTreatments.length, 5);
  console.log(`✓ Stage 2: Converted to Route Card ${rc.route_card_no} with 5 Heat Treatment steps`);

  // 4. Negative Test: Strict Stage-Gate Lock (cannot start Roughing before RM QC passes)
  await api('POST', `/api/route-cards/${rcId}/operations/start`, {
    token,
    body: { stage: 'ROUGHING', machine_id: roughMachine.id },
    expectStatus: 400,
  });
  console.log('✓ Stage-Gate Lock verified: Roughing blocked before RM QC');

  // 5. Stage 3: Issue RM -> Fail RM QC -> Return -> Re-Issue -> Pass RM QC
  await api('POST', `/api/route-cards/${rcId}/rm-issue`, {
    token,
    body: { rm_stock_id: rmStock.id, rm_issued_qty: 20 },
  });
  const rmFail = await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: { qc_gate: 'RM_QC', decision: 'FAIL', defect_reason: 'Surface crack on bar' },
  });
  assert.strictEqual(rmFail.data.data.status, 'RM_HOLD_RETURN');

  await api('POST', `/api/route-cards/${rcId}/rm-return`, {
    token,
    body: { restock_to_store: true, reason: 'Returned cracked bar to vendor' },
  });
  await api('POST', `/api/route-cards/${rcId}/rm-issue`, {
    token,
    body: { rm_stock_id: rmStock.id, rm_issued_qty: 20 },
  });
  const rmPass = await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: {
      qc_gate: 'RM_QC',
      decision: 'PASS',
      material_grade_verified: true,
      heat_number_verified: true,
      test_cert_verified: true,
    },
  });
  assert.strictEqual(rmPass.data.data.current_stage, 'HEAT_TREATMENT');
  console.log('✓ Stage 3: RM Issue + Fail/Return Loop + RM QC Pass -> HEAT_TREATMENT');

  // 6. Stage 4: Heat Treatment (Verify Sequential Lock + Complete all 5 steps)
  const steps = rmPass.data.data.heatTreatments;
  await api('PATCH', `/api/route-cards/${rcId}/heat-treatment/${steps[1].id}`, {
    token,
    body: { status: 'COMPLETED' },
    expectStatus: 400,
  });
  console.log('✓ Sequential Heat Treatment Lock verified: Step 2 blocked before Step 1');

  await api('POST', `/api/route-cards/${rcId}/heat-treatment/challan`, {
    token,
    body: { mode: 'VENDOR', cost: 2400 },
  });

  let htRes;
  for (const step of steps) {
    htRes = await api('PATCH', `/api/route-cards/${rcId}/heat-treatment/${step.id}`, {
      token,
      body: { status: 'COMPLETED', temperature_c: '850', actual_hardness: '54 HRC', test_cert_no: 'HTC-9001' },
    });
  }
  assert.strictEqual(htRes.data.data.current_stage, 'ROUGHING');
  console.log('✓ Stage 4: 5 Heat Treatment sub-processes completed -> ROUGHING');

  // 7. Stage 5: Roughing Operation
  const rStart = await api('POST', `/api/route-cards/${rcId}/operations/start`, {
    token,
    body: { stage: 'ROUGHING', machine_id: roughMachine.id, input_qty: 10 },
  });
  const rDone = await api('POST', `/api/route-cards/${rcId}/operations/${rStart.data.data.operation_id}/complete`, {
    token,
    body: { run_time_mins: 150, output_qty: 10 },
  });
  assert.strictEqual(rDone.data.data.current_stage, 'CNC_QC');
  console.log('✓ Stage 5: Roughing completed (150 mins, qty 10) -> CNC_QC');

  // 8. Stage 6: CNC + Rework Loop + Partial Reject (Scrap Log) + Pass
  const cnc1 = await api('POST', `/api/route-cards/${rcId}/operations/start`, {
    token,
    body: { stage: 'CNC_QC', machine_id: cncMachine.id, program_no: 'O1024', input_qty: 10 },
  });
  await api('POST', `/api/route-cards/${rcId}/operations/${cnc1.data.data.operation_id}/complete`, {
    token,
    body: { run_time_mins: 300, output_qty: 10 },
  });
  const cncRework = await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: { qc_gate: 'CNC_QC', decision: 'REWORK', rework_qty: 2, defect_reason: 'Bore +0.04mm oversize' },
  });
  assert.strictEqual(cncRework.data.data.status, 'REWORK');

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
  assert.strictEqual(cncPass.data.data.scrapLogs.length, 1);
  console.log('✓ Stage 6: CNC + Rework Loop + 1 Scrap Logged + Pass (9 good) -> VMC_QC');

  // 9. Stage 7: VMC + VMC QC Pass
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
  console.log('✓ Stage 7: VMC Machining + VMC QC Pass -> COATING');

  // 10. Stage 8: Coating
  await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'SEND_COATING', coating_type: 'Black Oxide', coating_mode: 'VENDOR' },
  });
  const coatDone = await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'COMPLETE_COATING', coating_batch_no: 'CB-77', coating_completed_qty: 9, coating_cost: 1750 },
  });
  assert.strictEqual(coatDone.data.data.current_stage, 'FINAL_INSPECTION');
  console.log('✓ Stage 8: Coating completed -> FINAL_INSPECTION');

  // 11. Stage 9: Final Inspection (Digital Sign-Off)
  const finalQc = await api('POST', `/api/route-cards/${rcId}/qc-gate`, {
    token,
    body: {
      qc_gate: 'FINAL_INSPECTION',
      decision: 'PASS',
      inspected_qty: 9,
      passed_qty: 9,
      visual_check_passed: true,
      coating_check_passed: true,
      dimension_notes: 'All critical bores within ±0.01mm',
    },
  });
  assert.strictEqual(finalQc.data.data.current_stage, 'MARKING');
  assert(finalQc.data.data.final_inspection_cert_no, 'Final Inspection Certificate No should be generated');
  console.log(`✓ Stage 9: Final Inspection PASSED (${finalQc.data.data.final_inspection_cert_no}) -> MARKING`);

  // 12. Stage 10: Marking
  const markDone = await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: { action: 'COMPLETE_MARKING', marking_type: 'Laser Marking', marking_cost: 450 },
  });
  assert.strictEqual(markDone.data.data.current_stage, 'DISPATCH_BILLING');
  console.log(`✓ Stage 10: Marking completed (${markDone.data.data.marking_serial_from}..${markDone.data.data.marking_serial_to}) -> DISPATCH_BILLING`);

  // 13. Stage 11: GST Tax Invoice + Payment + Dispatch & Complete
  const inv = await api('POST', '/api/invoices', {
    token,
    body: { route_card_id: rcId, customer_id: customerId, invoice_type: 'Tax Invoice', tax_rate_pct: 18 },
  });
  const invoiceId = inv.data.id;
  await api('POST', '/api/payments', {
    token,
    body: { invoice_id: invoiceId, customer_id: customerId, amount: inv.data.total_amount, payment_mode: 'Bank Transfer', reference_no: 'UTR-SMOKE-01' },
  });
  const dispatched = await api('POST', `/api/route-cards/${rcId}/stage-action`, {
    token,
    body: {
      action: 'DISPATCH_AND_COMPLETE',
      invoice_id: invoiceId,
      invoice_no: inv.data.invoice_number,
      transporter_name: 'FastTrack Logistics',
      vehicle_no: 'MH12AB4567',
    },
  });
  assert.strictEqual(dispatched.data.data.status, 'COMPLETED');
  console.log(`✓ Stage 11: Invoice ${inv.data.invoice_number} paid & Route Card DISPATCHED/COMPLETED`);

  // 14. Management Endpoints & All 6 Server-Side PDFs
  const trace = await api('GET', `/api/route-cards/${rcId}/traceability`, { token });
  assert(trace.data.data.raw_material.heat_number, 'Traceability must include RM heat number');
  const costCmp = await api('GET', `/api/route-cards/${rcId}/cost-comparison`, { token });
  assert(costCmp.data.data.actual.total_actual_cost > 0, 'Actual cost must be > 0');
  const dash = await api('GET', '/api/dashboard/admin', { token });
  assert(dash.data.stage_pipeline.length === 11, 'Dashboard must return 11 stages');
  const profit = await api('GET', '/api/reports/profit-analysis', { token });
  assert(profit.data.total_route_cards >= 1);
  console.log('✓ Management APIs verified (Traceability, Cost Comparison, Live Dashboard, Profit Analysis)');

  const pdfPaths = [
    `/api/pdf/quotation/${inquiryId}`,
    `/api/pdf/route-card/${rcId}`,
    `/api/pdf/job-work-challan/${rcId}?type=heat_treatment`,
    `/api/pdf/qc-certificate/${rcId}`,
    `/api/pdf/dispatch/${rcId}`,
    `/api/pdf/invoice/${invoiceId}`,
  ];
  for (const p of pdfPaths) {
    const pdfRes = await api('GET', p, { token, raw: true });
    assert.strictEqual(pdfRes.status, 200, `PDF ${p} failed`);
    assert(pdfRes.buffer.slice(0, 5).toString() === '%PDF-', `PDF ${p} did not return valid PDF header`);
  }
  console.log(`✓ All ${pdfPaths.length} Server-Side PDF generators returned valid PDFs!`);
  console.log('\n=== ALL 11-STAGE CNC & VMC SMOKE TESTS PASSED! ===\n');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n✗ SMOKE TEST FAILED:', err.message);
    process.exit(1);
  });
