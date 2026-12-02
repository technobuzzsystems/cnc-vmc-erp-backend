'use strict';

const bcrypt = require('bcryptjs');

/**
 * Demo records for laser_erp_demo only.
 * Run the RBAC permission seeder first so these users receive existing roles.
 */

const DEMO_DATABASE = 'laser_erp_demo';

const USERS = [
  { username: 'admin', full_name: 'Demo Admin', role_code: 'ADMIN', password: 'admin@123' },
  { username: 'designer', full_name: 'Demo Designer', role_code: 'DESIGNER', password: 'designer@123' },
  { username: 'production', full_name: 'Demo Production Supervisor', role_code: 'SUPERVISOR', password: 'production@123' },
  { username: 'operator', full_name: 'Demo Cutting Operator', role_code: 'CUTTING_OPERATOR', password: 'operator@123' },
  { username: 'purchase', full_name: 'Demo Purchase Officer', role_code: 'PO_MANAGER', password: 'purchase@123' },
  { username: 'qc', full_name: 'Demo QC Inspector', role_code: 'CUTTING_QC_INSPECTOR', password: 'qc@123' },
];

module.exports = {
  async up() {
    const models = require('../models');
    const { sequelize } = models;
    await assertDemoDatabase(sequelize);

    const existing = await models.User.findOne({ where: { username: 'designer' } });
    if (existing) {
      console.log('Demo data already present. Skipping.');
      return;
    }

    const transaction = await sequelize.transaction();
    try {
      const users = await seedUsers(models, transaction);
      const masters = await seedMasters(models, users, transaction);
      await seedJobCards(models, users, masters, transaction);
      await seedEmailBranding(models, users.admin, transaction);
      await transaction.commit();
      console.log('Demo data seeded into laser_erp_demo.');
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    const models = require('../models');
    await assertDemoDatabase(models.sequelize);
    const usernames = USERS.map((user) => user.username);
    await models.User.destroy({ where: { username: usernames }, force: true });
    console.log('Removed demo users. Related demo masters were left in place.');
  },
};

async function assertDemoDatabase(sequelize) {
  const [rows] = await sequelize.query('SELECT current_database() AS name');
  const name = rows[0] && rows[0].name;
  if (name !== DEMO_DATABASE) {
    throw new Error(`Refusing to seed demo data into "${name}". Only ${DEMO_DATABASE} is allowed.`);
  }
}

async function insertPoItem(sequelize, row, transaction) {
  await sequelize.query(
    `INSERT INTO purchase_order_items (
      purchase_order_id, item_id, item_name, unit_id, quantity, quantity_received,
      last_purchase_price, current_purchase_price, gst_applicable, gst_percentage,
      cgst_pct, sgst_pct, igst_pct, amount, cgst_amount, sgst_amount, igst_amount,
      total_gst, grand_total, thickness, thickness_unit, thickness_mm, length_mm,
      width_mm, receive_closed, created_at, updated_at
    ) VALUES (
      :purchase_order_id, :item_id, :item_name, :unit_id, :quantity, :quantity_received,
      :last_purchase_price, :current_purchase_price, :gst_applicable, :gst_percentage,
      :cgst_pct, :sgst_pct, :igst_pct, :amount, :cgst_amount, :sgst_amount, :igst_amount,
      :total_gst, :grand_total, :thickness, 'mm', :thickness_mm, :length_mm,
      :width_mm, :receive_closed, NOW(), NOW()
    )`,
    {
      replacements: {
        last_purchase_price: row.current_purchase_price,
        igst_pct: 18,
        igst_amount: 0,
        ...row,
      },
      transaction,
    }
  );
}

async function seedUsers(models, transaction) {
  const passwordHashes = {};
  for (const user of USERS) {
    passwordHashes[user.username] = await bcrypt.hash(user.password, 10);
  }

  const created = {};
  for (const user of USERS) {
    const role = await models.Role.findOne({
      where: { role_code: user.role_code },
      transaction,
    });
    if (!role) {
      throw new Error(`Role ${user.role_code} is missing. Run the RBAC permission seeder first.`);
    }

    created[user.username] = await models.User.create({
      user_code: user.username,
      full_name: user.full_name,
      username: user.username,
      email: `${user.username}@demo.lasererp.com`,
      password_hash: passwordHashes[user.username],
      role: role.name,
      role_id: role.id,
      status: 'Active',
    }, { transaction });
  }

  return {
    admin: created.admin,
    designer: created.designer,
    production: created.production,
    operator: created.operator,
    purchase: created.purchase,
    qc: created.qc,
  };
}

async function seedMasters(models, users, transaction) {
  const sheetUnit = await models.UnitMaster.create({
    unit_code: 'SHT',
    unit_name: 'Sheet',
    short_name: 'Sht',
  }, { transaction });
  const kgUnit = await models.UnitMaster.create({
    unit_code: 'KG',
    unit_name: 'Kilogram',
    short_name: 'Kg',
  }, { transaction });
  const nosUnit = await models.UnitMaster.create({
    unit_code: 'NOS',
    unit_name: 'Numbers',
    short_name: 'Nos',
  }, { transaction });

  const mildSteel = await models.MaterialMaster.create({
    material_code: 'MS',
    material_name: 'Mild Steel',
    material_rate: 68,
    density: 7.85,
  }, { transaction });
  const stainless = await models.MaterialMaster.create({
    material_code: 'SS304',
    material_name: 'Stainless Steel 304',
    material_rate: 210,
    density: 8.0,
  }, { transaction });
  const aluminium = await models.MaterialMaster.create({
    material_code: 'AL',
    material_name: 'Aluminium 5052',
    material_rate: 280,
    density: 2.68,
  }, { transaction });

  const laser = await models.Machine.create({
    machine_code: 'LC-01',
    name: 'Demo Fiber Laser 6kW',
    type: 'Laser',
    capacity: '6 kW / 25 mm',
    status: 'Active',
    running_hours: 1240,
  }, { transaction });
  const press = await models.Machine.create({
    machine_code: 'PB-01',
    name: 'Demo Press Brake 160T',
    type: 'Bending',
    capacity: '160 ton / 3 m',
    status: 'Active',
    running_hours: 860,
  }, { transaction });

  const customers = {};
  const customerRows = [
    ['CUST-001', 'Northwind Enclosures', 'Asha Menon', '9800000001'],
    ['CUST-002', 'BrightPanel Systems', 'Ravi Shah', '9800000002'],
    ['CUST-003', 'Metro Cabinet Works', 'Neha Iyer', '9800000003'],
    ['CUST-004', 'Summit HVAC Parts', 'Karan Das', '9800000004'],
  ];
  for (const [code, company, person, mobile] of customerRows) {
    customers[code] = await models.Customer.create({
      customer_code: code,
      company_name: company,
      name: person,
      contact_person: person,
      mobile,
      email: `${code.toLowerCase()}@example.test`,
      address: 'Demo Industrial Estate, Phase 2',
      gst_number: '27AAAAA0000A1Z5',
      outstanding_amount: code === 'CUST-004' ? 18500 : 0,
    }, { transaction });
  }

  const vendor = await models.VendorMaster.create({
    vendor_code: 'VEN-001',
    vendor_name: 'Demo Steel Traders',
    contact_person: 'Pooja Nair',
    mobile: '9800000101',
    email: 'sales@demosteel.test',
    gst_number: '29BBBBB0000B1Z8',
    address: 'Plot 12, Demo Market Yard',
    city: 'Demo City',
    state: 'Demo State',
    status: 'Active',
  }, { transaction });
  await models.VendorMaster.create({
    vendor_code: 'VEN-002',
    vendor_name: 'Sample Gas Supplies',
    contact_person: 'Amit Rao',
    mobile: '9800000102',
    email: 'orders@samplegas.test',
    address: 'Gate 4, Demo Logistics Park',
    city: 'Demo City',
    state: 'Demo State',
    status: 'Active',
  }, { transaction });

  const msSheet = await models.ItemMaster.create({
    item_code: 'ITM-MS-2',
    short_code: 'MS2',
    item_name: 'Mild Steel Sheet 2 mm',
    description: 'Category: Sheet. Subcategory: Mild Steel.',
    category: 'Sheet / Mild Steel',
    unit_id: sheetUnit.id,
    vendor_id: vendor.id,
    material_id: mildSteel.id,
    gst_applicable: true,
    gst_percentage: 18,
    cgst_pct: 9,
    sgst_pct: 9,
    igst_pct: 18,
  }, { transaction });
  const ssSheet = await models.ItemMaster.create({
    item_code: 'ITM-SS-15',
    short_code: 'SS15',
    item_name: 'Stainless Sheet 1.5 mm',
    description: 'Category: Sheet. Subcategory: Stainless Steel.',
    category: 'Sheet / Stainless Steel',
    unit_id: sheetUnit.id,
    vendor_id: vendor.id,
    material_id: stainless.id,
    gst_applicable: true,
    gst_percentage: 18,
    cgst_pct: 9,
    sgst_pct: 9,
    igst_pct: 18,
  }, { transaction });
  await models.ItemMaster.create({
    item_code: 'ITM-AL-3',
    short_code: 'AL3',
    item_name: 'Aluminium Sheet 3 mm',
    description: 'Category: Sheet. Subcategory: Aluminium.',
    category: 'Sheet / Aluminium',
    unit_id: sheetUnit.id,
    material_id: aluminium.id,
    gst_applicable: true,
    gst_percentage: 18,
    cgst_pct: 9,
    sgst_pct: 9,
    igst_pct: 18,
  }, { transaction });

  await models.VendorItemPrice.create({
    vendor_id: vendor.id,
    item_id: msSheet.id,
    price: 72,
    remarks: 'Demo list price per kg',
    status: 'Active',
  }, { transaction });

  await models.SheetStock.create({
    material_id: mildSteel.id,
    thickness: 2,
    thickness_unit: 'mm',
    thickness_mm: 2,
    length_mm: 2500,
    width_mm: 1250,
    quantity_on_hand: 40,
    min_stock_level: 8,
    remarks: 'Demo shop stock',
    created_by: users.purchase.id,
  }, { transaction });
  await models.SheetStock.create({
    material_id: stainless.id,
    thickness: 1.5,
    thickness_unit: 'mm',
    thickness_mm: 1.5,
    length_mm: 2500,
    width_mm: 1250,
    quantity_on_hand: 18,
    min_stock_level: 5,
    remarks: 'Demo shop stock',
    created_by: users.purchase.id,
  }, { transaction });

  const po = await models.PurchaseOrder.create({
    po_number: 'PO-DEMO-001',
    vendor_id: vendor.id,
    po_date: '2026-09-20',
    expected_delivery_date: '2026-09-28',
    remarks: 'Demo purchase for mild steel sheets',
    status: 'Ordered',
    subtotal: 36000,
    total_gst: 6480,
    grand_total: 42480,
  }, { transaction });
  await insertPoItem(models.sequelize, {
    purchase_order_id: po.id,
    item_id: msSheet.id,
    item_name: msSheet.item_name,
    unit_id: sheetUnit.id,
    quantity: 20,
    quantity_received: 0,
    current_purchase_price: 1800,
    gst_applicable: true,
    gst_percentage: 18,
    cgst_pct: 9,
    sgst_pct: 9,
    amount: 36000,
    cgst_amount: 3240,
    sgst_amount: 3240,
    total_gst: 6480,
    grand_total: 42480,
    thickness: 2,
    thickness_mm: 2,
    length_mm: 2500,
    width_mm: 1250,
    receive_closed: false,
  }, transaction);

  const receivedPo = await models.PurchaseOrder.create({
    po_number: 'PO-DEMO-002',
    vendor_id: vendor.id,
    po_date: '2026-09-10',
    expected_delivery_date: '2026-09-18',
    remarks: 'Demo received stainless sheets',
    status: 'Received',
    subtotal: 24000,
    total_gst: 4320,
    grand_total: 28320,
  }, { transaction });
  await insertPoItem(models.sequelize, {
    purchase_order_id: receivedPo.id,
    item_id: ssSheet.id,
    item_name: ssSheet.item_name,
    unit_id: sheetUnit.id,
    quantity: 10,
    quantity_received: 10,
    current_purchase_price: 2400,
    gst_applicable: true,
    gst_percentage: 18,
    cgst_pct: 9,
    sgst_pct: 9,
    amount: 24000,
    cgst_amount: 2160,
    sgst_amount: 2160,
    total_gst: 4320,
    grand_total: 28320,
    thickness: 1.5,
    thickness_mm: 1.5,
    length_mm: 2500,
    width_mm: 1250,
    receive_closed: true,
  }, transaction);

  const inquiry = await models.Inquiry.create({
    inquiry_code: 'INQ-DEMO-001',
    customer_id: customers['CUST-001'].id,
    company_name: 'Northwind Enclosures',
    customer_name: 'Asha Menon',
    mobile: '9800000001',
    email: 'cust-001@example.test',
    source: 'Email',
    status: 'Quoted',
    notes: 'Demo enclosure inquiry',
  }, { transaction });
  await models.Inquiry.create({
    inquiry_code: 'INQ-DEMO-002',
    customer_id: customers['CUST-002'].id,
    company_name: 'BrightPanel Systems',
    customer_name: 'Ravi Shah',
    mobile: '9800000002',
    source: 'WhatsApp',
    status: 'Received',
    notes: 'Demo panel inquiry, not yet quoted',
  }, { transaction });
  await models.Drawing.create({
    drawing_code: 'DWG-DEMO-001',
    inquiry_id: inquiry.id,
    filename: 'demo-enclosure.pdf',
    file_path: 'demo/drawings/demo-enclosure.pdf',
    file_type: 'application/pdf',
    version: 1,
    is_approved: true,
    approved_by: users.designer.id,
  }, { transaction });

  return {
    customers,
    laser,
    press,
    mildSteel,
    stainless,
    kgUnit,
    nosUnit,
  };
}

async function seedJobCards(models, users, masters, transaction) {
  const now = new Date('2026-09-28T10:00:00');
  const base = {
    programmer_name: 'Demo Designer',
    programmer_user_id: users.designer.id,
    gas_type: 'Nitrogen',
    priority: 'Normal',
    job_date: '2026-09-28',
    is_draft: false,
    with_material: true,
    with_po: false,
    bending_required: false,
    auto_card_drawing: false,
    billing_status: 'UNBILLED',
  };

  async function addJob(fields, processQty) {
    const job = await models.JobCard.create({ ...base, ...fields }, { transaction });
    await models.JobCardProcess.create({
      job_card_id: job.id,
      particular: 'Job Qty',
      required_qty: processQty,
      actual_qty: fields.status === 'Completed' ? processQty : 0,
    }, { transaction });
    return job;
  }

  await addJob({
    job_number: 'JC-DEMO-001',
    customer_id: masters.customers['CUST-001'].id,
    material_name: 'Mild Steel',
    thickness_mm: 2,
    status: 'Pending',
    ready_for_cutting: false,
    machine_no: masters.laser.id,
  }, 25);

  await addJob({
    job_number: 'JC-DEMO-002',
    customer_id: masters.customers['CUST-002'].id,
    material_name: 'Mild Steel',
    thickness_mm: 3,
    status: 'Pending',
    ready_for_cutting: true,
    designer_released_at: now,
    machine_no: masters.laser.id,
    machine_operator_id: users.operator.id,
    machine_operator: users.operator.full_name,
    assigned_by: users.production.id,
    assigned_at: now,
  }, 40);

  await addJob({
    job_number: 'JC-DEMO-003',
    customer_id: masters.customers['CUST-001'].id,
    material_name: 'Stainless Steel 304',
    thickness_mm: 1.5,
    status: 'Cutting',
    cutting_status: 'in_progress',
    ready_for_cutting: true,
    is_paused: false,
    cutting_started_at: now,
    machine_no: masters.laser.id,
    machine_operator_id: users.operator.id,
    machine_operator: users.operator.full_name,
    assigned_by: users.production.id,
    assigned_at: now,
  }, 16);

  await addJob({
    job_number: 'JC-DEMO-004',
    customer_id: masters.customers['CUST-003'].id,
    material_name: 'Mild Steel',
    thickness_mm: 2,
    status: 'Cutting',
    cutting_status: 'stopped',
    ready_for_cutting: true,
    is_paused: true,
    pause_reason: 'Material Not Available',
    cutting_started_at: now,
    machine_no: masters.laser.id,
    machine_operator_id: users.operator.id,
    machine_operator: users.operator.full_name,
  }, 10);

  await addJob({
    job_number: 'JC-DEMO-005',
    customer_id: masters.customers['CUST-002'].id,
    material_name: 'Mild Steel',
    thickness_mm: 4,
    status: 'Cutting QC',
    cutting_qc_status: 'pending',
    ready_for_cutting: true,
    cutting_completed_at: now,
    machine_no: masters.laser.id,
  }, 30);

  await addJob({
    job_number: 'JC-DEMO-006',
    customer_id: masters.customers['CUST-003'].id,
    material_name: 'Mild Steel',
    thickness_mm: 2,
    status: 'Cutting QC',
    cutting_qc_status: 'rejected',
    is_qc_blocked: true,
    qc_block_stage: 'Cutting QC',
    qc_block_reason: 'Demo edge burr above limit',
    qc_blocked_at: now,
    qc_blocked_by: users.qc.id,
    ready_for_cutting: true,
    machine_no: masters.laser.id,
  }, 12);

  await models.QCInspection.create({
    job_card_id: (await models.JobCard.findOne({
      where: { job_number: 'JC-DEMO-006' },
      transaction,
    })).id,
    inspection_type: 'Cutting',
    status: 'Rejected',
    inspector_id: users.qc.id,
    inspected_at: now,
    accepted_qty: 8,
    rejected_qty: 4,
    remarks: 'Demo rejection for the QC blocked list',
  }, { transaction });

  await addJob({
    job_number: 'JC-DEMO-007',
    customer_id: masters.customers['CUST-001'].id,
    material_name: 'Mild Steel',
    thickness_mm: 2,
    status: 'Bending',
    bending_required: true,
    bending_status: 'pending',
    cutting_qc_status: 'passed',
    cutting_qc_passed_at: now,
    ready_for_cutting: true,
    machine_no: masters.laser.id,
    bending_machine_no: masters.press.id,
  }, 20);

  await addJob({
    job_number: 'JC-DEMO-008',
    customer_id: masters.customers['CUST-004'].id,
    material_name: 'Aluminium 5052',
    thickness_mm: 3,
    status: 'Bending QC',
    bending_required: true,
    bending_qc_status: 'pending',
    cutting_qc_status: 'passed',
    bending_completed_at: now,
    ready_for_cutting: true,
    machine_no: masters.laser.id,
    bending_machine_no: masters.press.id,
  }, 8);

  await addJob({
    job_number: 'JC-DEMO-009',
    customer_id: masters.customers['CUST-002'].id,
    material_name: 'Mild Steel',
    thickness_mm: 5,
    status: 'Charges',
    bending_required: true,
    cutting_qc_status: 'passed',
    bending_qc_status: 'passed',
    ready_for_cutting: true,
    charge_qty: 15,
    unit_price: 450,
    charges_amount: 6750,
  }, 15);

  await addJob({
    job_number: 'JC-DEMO-010',
    customer_id: masters.customers['CUST-003'].id,
    material_name: 'Stainless Steel 304',
    thickness_mm: 1.5,
    status: 'Invoicing',
    cutting_qc_status: 'passed',
    bending_qc_status: 'passed',
    bending_required: true,
    ready_for_cutting: true,
    charge_qty: 22,
    unit_price: 380,
    charges_amount: 8360,
    charges_marked_at: now,
    charges_marked_by: users.admin.id,
  }, 22);

  const dispatchCustomer = masters.customers['CUST-001'];
  const taxInvoice = await models.Invoice.create({
    customer_id: dispatchCustomer.id,
    invoice_number: 'INV-DEMO-001',
    invoice_type: 'Tax Invoice',
    invoice_date: '2026-09-29',
    subtotal: 12000,
    taxable_amount: 12000,
    tax_rate_pct: 18,
    cgst: 1080,
    sgst: 1080,
    tax_amount: 2160,
    total_amount: 14160,
    status: 'Unpaid',
    created_by: users.admin.id,
  }, { transaction });
  const dispatchJob = await addJob({
    job_number: 'JC-DEMO-011',
    customer_id: dispatchCustomer.id,
    material_name: 'Mild Steel',
    thickness_mm: 2,
    status: 'Dispatch',
    dispatch_status: 'ready_for_dispatch',
    tax_invoice_id: taxInvoice.id,
    billing_status: 'FULLY_INVOICED',
    invoice_number: taxInvoice.invoice_number,
    invoice_date: '2026-09-29',
    ready_for_cutting: true,
    cutting_qc_status: 'passed',
    bending_required: false,
    dispatch_user_id: users.production.id,
    dispatch_user: users.production.full_name,
    dispatch_assigned_by: users.admin.id,
    dispatch_assigned_at: now,
  }, 18);
  await taxInvoice.update({ job_card_id: dispatchJob.id }, { transaction });

  const completedCustomer = masters.customers['CUST-004'];
  const challan = await models.Invoice.create({
    customer_id: completedCustomer.id,
    invoice_number: 'DC-DEMO-001',
    invoice_type: 'Delivery Challan',
    invoice_date: '2026-09-27',
    subtotal: 9000,
    taxable_amount: 9000,
    tax_rate_pct: 0,
    tax_amount: 0,
    total_amount: 9000,
    status: 'Paid',
    created_by: users.admin.id,
  }, { transaction });
  const completedJob = await addJob({
    job_number: 'JC-DEMO-012',
    customer_id: completedCustomer.id,
    material_name: 'Mild Steel',
    thickness_mm: 6,
    status: 'Completed',
    dispatch_status: 'dispatched',
    dispatched_at: now,
    date_of_dispatch: '2026-09-27',
    challan_number: 'DC-DEMO-001',
    challan_date: '2026-09-27',
    vehicle_number: 'MH00DE0001',
    driver_name: 'Demo Driver',
    transporter_name: 'Demo Transport',
    delivery_challan_invoice_id: challan.id,
    billing_status: 'FULLY_INVOICED',
    ready_for_cutting: true,
    cutting_qc_status: 'passed',
    bending_qc_status: 'passed',
    bending_required: true,
  }, 6);
  await challan.update({ job_card_id: completedJob.id }, { transaction });
}

async function seedEmailBranding(models, admin, transaction) {
  const branding = {
    dispatch_subject: 'Your Order Has Been Dispatched | Laser ERP',
    company_signature: 'Thank you for reviewing Laser ERP.\nThis is demonstration data.',
    contact_email: 'demo@lasererp.com',
    contact_website: 'www.lasererp.com',
    contact_phone: '00000 00000',
    contact_address: 'Demo Address, Industrial Area, Phase 1, Demo City – 000000',
    updated_by: admin.id,
  };

  const existing = await models.EmailSetting.findOne({ transaction });
  if (existing) {
    await existing.update(branding, { transaction });
    return;
  }

  await models.EmailSetting.create({
    reminders_enabled: false,
    reminder_days: [7, 15, 30],
    reminder_subject: 'Payment Reminder | Invoice {{invoice_number}}',
    overdue_block_enabled: false,
    overdue_block_days: 30,
    ...branding,
  }, { transaction });
}
