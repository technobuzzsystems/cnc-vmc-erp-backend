'use strict';

const bcrypt = require('bcryptjs');
const models = require('../models');
const { HEAT_TREATMENT_SUBPROCESSES } = require('../utils/cncVmcWorkflow');

/**
 * Seed realistic CNC & VMC demo masters and sample Route Cards across stages.
 * Safe to re-run (idempotent checks).
 */
module.exports = {
  async up() {
    const existingCustomer = await models.Customer.findOne({ where: { customer_code: 'CUS-000001' } });
    if (existingCustomer) {
      console.log('CNC/VMC demo data already present. Skipping.');
      return;
    }

    const transaction = await models.sequelize.transaction();
    try {
      // 1. Additional Demo Users per Role
      const demoUsers = [
        { user_code: 'USR-000002', full_name: 'Rohan Deshmukh', username: 'sales', email: 'sales@cncvmcerp.com', role_code: 'SALES_PLANNER', password: 'password123' },
        { user_code: 'USR-000003', full_name: 'Suresh Patil', username: 'store', email: 'store@cncvmcerp.com', role_code: 'STORE_OFFICER', password: 'password123' },
        { user_code: 'USR-000004', full_name: 'Meera Kulkarni', username: 'qc', email: 'qc@cncvmcerp.com', role_code: 'QC_INSPECTOR', password: 'password123' },
        { user_code: 'USR-000005', full_name: 'Vikram Joshi', username: 'production', email: 'production@cncvmcerp.com', role_code: 'PRODUCTION_COORDINATOR', password: 'password123' },
        { user_code: 'USR-000006', full_name: 'Ajay Shinde', username: 'operator', email: 'operator@cncvmcerp.com', role_code: 'MACHINE_OPERATOR', password: 'password123' },
        { user_code: 'USR-000007', full_name: 'Nitin Pawar', username: 'dispatch', email: 'dispatch@cncvmcerp.com', role_code: 'MARKING_DISPATCH', password: 'password123' },
        { user_code: 'USR-000008', full_name: 'Priya Mehta', username: 'accounts', email: 'accounts@cncvmcerp.com', role_code: 'ACCOUNTANT', password: 'password123' },
      ];

      const usersByUsername = {};
      const adminUser = await models.User.findOne({ where: { username: 'admin' }, transaction });
      usersByUsername.admin = adminUser;

      for (const u of demoUsers) {
        const role = await models.Role.findOne({ where: { role_code: u.role_code }, transaction });
        if (!role) continue;
        const hash = await bcrypt.hash(u.password, 10);
        const [user] = await models.User.findOrCreate({
          where: { username: u.username },
          defaults: {
            user_code: u.user_code,
            full_name: u.full_name,
            username: u.username,
            email: u.email,
            password_hash: hash,
            role: role.name,
            role_id: role.id,
            status: 'Active',
          },
          transaction,
        });
        usersByUsername[u.username] = user;
      }

      // 2. Units
      const [kgUnit] = await models.UnitMaster.findOrCreate({
        where: { unit_code: 'UNT-001' },
        defaults: { unit_code: 'UNT-001', unit_name: 'Kilogram', short_name: 'KG' },
        transaction,
      });
      await models.UnitMaster.findOrCreate({
        where: { unit_code: 'UNT-002' },
        defaults: { unit_code: 'UNT-002', unit_name: 'Numbers', short_name: 'NOS' },
        transaction,
      });

      // 3. Materials
      const [en24] = await models.MaterialMaster.findOrCreate({
        where: { material_code: 'MAT-001' },
        defaults: { material_code: 'MAT-001', material_name: 'Alloy Steel EN24', material_rate: 145, density: 7.85 },
        transaction,
      });
      const [ss304] = await models.MaterialMaster.findOrCreate({
        where: { material_code: 'MAT-002' },
        defaults: { material_code: 'MAT-002', material_name: 'Stainless Steel SS304', material_rate: 235, density: 7.93 },
        transaction,
      });
      const [al6061] = await models.MaterialMaster.findOrCreate({
        where: { material_code: 'MAT-003' },
        defaults: { material_code: 'MAT-003', material_name: 'Aluminium 6061-T6', material_rate: 310, density: 2.7 },
        transaction,
      });

      // 4. Vendors (RM Supplier, Heat Treatment Vendor, Coating Vendor)
      const [rmVendor] = await models.VendorMaster.findOrCreate({
        where: { vendor_code: 'VND-000001' },
        defaults: {
          vendor_code: 'VND-000001',
          vendor_name: 'Bharat Alloy Steels Pvt. Ltd.',
          contact_person: 'Rajesh Gupta',
          mobile: '9822011223',
          email: 'dispatch@bharatalloys.example.com',
          gst_number: '27AABCB1234A1Z1',
          city: 'Pune',
          state: 'Maharashtra',
          status: 'Active',
        },
        transaction,
      });
      const [htVendor] = await models.VendorMaster.findOrCreate({
        where: { vendor_code: 'VND-000002' },
        defaults: {
          vendor_code: 'VND-000002',
          vendor_name: 'Precision Thermal Treaters',
          contact_person: 'Anil Kulkarni',
          mobile: '9822033445',
          email: 'jobs@precisionthermal.example.com',
          gst_number: '27AABCP5678B1Z2',
          city: 'Pune',
          state: 'Maharashtra',
          status: 'Active',
        },
        transaction,
      });
      const [coatVendor] = await models.VendorMaster.findOrCreate({
        where: { vendor_code: 'VND-000003' },
        defaults: {
          vendor_code: 'VND-000003',
          vendor_name: 'Apex Surface Coatings',
          contact_person: 'Deepak Nair',
          mobile: '9822055667',
          email: 'coatings@apexsurface.example.com',
          gst_number: '27AABCA9012C1Z3',
          city: 'Pune',
          state: 'Maharashtra',
          status: 'Active',
        },
        transaction,
      });

      // 5. Items
      const [rmItem] = await models.ItemMaster.findOrCreate({
        where: { item_code: 'ITM-000001' },
        defaults: {
          item_code: 'ITM-000001',
          short_code: 'EN24-RB-60',
          item_name: 'EN24 Round Bar Ø60mm',
          category: 'Raw Material',
          unit_id: kgUnit.id,
          vendor_id: rmVendor.id,
          material_id: en24.id,
          gst_applicable: true,
          gst_type: 'CGST+SGST',
          gst_percentage: 18,
          cgst_pct: 9,
          sgst_pct: 9,
          igst_pct: 0,
        },
        transaction,
      });
      await models.VendorItemPrice.findOrCreate({
        where: { vendor_id: rmVendor.id, item_id: rmItem.id },
        defaults: { vendor_id: rmVendor.id, item_id: rmItem.id, price: 145, status: 'Active' },
        transaction,
      });

      // 6. CNC, VMC, Roughing Machines
      const machines = [
        { machine_code: 'MCH-000001', name: 'Roughing Lathe R-01', type: 'Roughing', capacity: 'Ø250 x 800mm', hourly_rate: 450, status: 'Active' },
        { machine_code: 'MCH-000002', name: 'CNC Turning Center CNC-01', type: 'CNC', capacity: 'LMW Smarturn 2-Axis', hourly_rate: 850, status: 'Active' },
        { machine_code: 'MCH-000003', name: 'VMC 3-Axis Center VMC-01', type: 'VMC', capacity: 'BFW BMV 60+ TC24', hourly_rate: 1200, status: 'Active' },
        { machine_code: 'MCH-000004', name: 'Sealed Quench Furnace HT-01', type: 'Heat Treatment', capacity: '500 kg / 1050°C', hourly_rate: 600, status: 'Active' },
        { machine_code: 'MCH-000005', name: 'Fiber Laser Marker MK-01', type: 'Marking', capacity: '30W Galvo', hourly_rate: 300, status: 'Active' },
      ];
      for (const m of machines) {
        await models.Machine.findOrCreate({
          where: { machine_code: m.machine_code },
          defaults: m,
          transaction,
        });
      }

      // 7. Customers
      const [cust1] = await models.Customer.findOrCreate({
        where: { customer_code: 'CUS-000001' },
        defaults: {
          customer_code: 'CUS-000001',
          company_name: 'Kalyani Precision Drives Ltd.',
          name: 'Sanjay Bhosale',
          contact_person: 'Sanjay Bhosale',
          mobile: '9823012345',
          email: 'procurement@kalyanidrives.example.com',
          gst_number: '27AABCK1234E1Z5',
          address: 'Bhosari MIDC, Sector 7, Pune 411026',
        },
        transaction,
      });
      const [cust2] = await models.Customer.findOrCreate({
        where: { customer_code: 'CUS-000002' },
        defaults: {
          customer_code: 'CUS-000002',
          company_name: 'Sahyadri Hydraulic Systems',
          name: 'Amol Kale',
          contact_person: 'Amol Kale',
          mobile: '9823067890',
          email: 'orders@sahyadrihydraulics.example.com',
          gst_number: '27AABCS5678F1Z6',
          address: 'Chakan Industrial Area Phase II, Pune 410501',
        },
        transaction,
      });

      // 8. Raw Material Stock + Ledger
      const [stock1] = await models.RawMaterialStock.findOrCreate({
        where: { heat_number: 'HT-EN24-2026-081' },
        defaults: {
          material_id: en24.id,
          material_name: 'Alloy Steel EN24',
          grade: 'EN24',
          shape: 'Round Bar',
          dimensions: 'Ø60mm x 3000mm',
          heat_number: 'HT-EN24-2026-081',
          batch_number: 'B-2026-01',
          supplier_vendor_id: rmVendor.id,
          quantity_available: 500,
          min_stock_level: 100,
          weight_kg: 500,
          unit_cost: 145,
          unit: 'KG',
          location: 'Rack A-01',
          test_cert_no: 'MTC-BA-9921',
          status: 'AVAILABLE',
          created_by: adminUser?.id || null,
        },
        transaction,
      });
      await models.RawMaterialStockLedger.create(
        {
          rm_stock_id: stock1.id,
          transaction_type: 'IN',
          quantity: 500,
          weight_kg: 500,
          balance_after: 500,
          heat_number: stock1.heat_number,
          reference_type: 'OPENING_STOCK',
          remarks: 'Initial opening RM stock',
          created_by: adminUser?.id || null,
        },
        { transaction }
      );

      await models.RawMaterialStock.findOrCreate({
        where: { heat_number: 'HT-SS304-2026-104' },
        defaults: {
          material_id: ss304.id,
          material_name: 'Stainless Steel SS304',
          grade: 'SS304',
          shape: 'Block',
          dimensions: '100 x 100 x 500mm',
          heat_number: 'HT-SS304-2026-104',
          batch_number: 'B-2026-02',
          supplier_vendor_id: rmVendor.id,
          quantity_available: 250,
          min_stock_level: 50,
          weight_kg: 250,
          unit_cost: 235,
          unit: 'KG',
          location: 'Rack B-03',
          test_cert_no: 'MTC-BA-9954',
          status: 'AVAILABLE',
          created_by: adminUser?.id || null,
        },
        transaction,
      });

      await models.RawMaterialStock.findOrCreate({
        where: { heat_number: 'HT-AL6061-2026-019' },
        defaults: {
          material_id: al6061.id,
          material_name: 'Aluminium 6061-T6',
          grade: 'AL6061-T6',
          shape: 'Flat Bar',
          dimensions: '80 x 40 x 1000mm',
          heat_number: 'HT-AL6061-2026-019',
          batch_number: 'B-2026-03',
          supplier_vendor_id: rmVendor.id,
          quantity_available: 180,
          min_stock_level: 40,
          weight_kg: 180,
          unit_cost: 310,
          unit: 'KG',
          location: 'Rack C-02',
          test_cert_no: 'MTC-AL-4410',
          status: 'AVAILABLE',
          created_by: adminUser?.id || null,
        },
        transaction,
      });

      // 9. Sample Route Card in RM_QC stage ready to demonstrate full flow
      const rc = await models.RouteCard.create(
        {
          route_card_no: 'RC-202601-0001',
          customer_id: cust1.id,
          customer_name: cust1.company_name,
          quote_no: 'QT-2026-0001',
          customer_po_no: 'KPD/PO/2026/412',
          customer_po_date: new Date().toISOString().slice(0, 10),
          part_name: 'Drive Shaft Coupling Hub',
          part_number: 'KPD-SHF-440',
          drawing_no: 'DRW-KPD-440',
          drawing_rev: 'Rev-B',
          material_grade: 'EN24',
          quantity: 25,
          good_qty: 25,
          priority: 'High',
          current_stage: 'RM_QC',
          status: 'ACTIVE',
          heat_treatment_required: true,
          heat_treatment_mode: 'VENDOR',
          heat_treatment_vendor_id: htVendor.id,
          coating_type: 'Black Oxide',
          coating_mode: 'VENDOR',
          coating_vendor_id: coatVendor.id,
          marking_type: 'Laser Marking',
          marking_text: 'KPD-SHF-440 / RC-202601-0001',
          unit_price: 1850,
          quoted_total: 46250,
          estimated_total_cost: 36500,
          created_by: adminUser?.id || null,
        },
        { transaction }
      );

      await models.RouteCardHeatTreatment.bulkCreate(
        HEAT_TREATMENT_SUBPROCESSES.map((s) => ({
          route_card_id: rc.id,
          step_order: s.step_order,
          process_name: s.process_name,
          enabled: true,
          mode: 'VENDOR',
          vendor_id: htVendor.id,
          status: 'PENDING',
          target_hardness: s.step_order === 3 ? '52-56 HRC' : null,
        })),
        { transaction }
      );

      await models.RouteCardStageLog.create(
        {
          route_card_id: rc.id,
          from_stage: 'QUOTE_PO',
          to_stage: 'RM_QC',
          action: 'ROUTE_CARD_CREATED',
          notes: 'Demo Route Card seeded at RM_QC stage',
          performed_by: adminUser?.id || null,
          performed_by_name: 'System Administrator',
        },
        { transaction }
      );

      // 10. Default Email Settings
      const existingEmailSetting = await models.EmailSetting.findOne({ transaction });
      if (!existingEmailSetting) {
        await models.EmailSetting.create(
          {
            reminders_enabled: true,
            reminder_days: [7, 15, 30],
            dispatch_subject: 'Your Order Has Been Dispatched | CNC & VMC ERP',
            reminder_subject: 'Payment Reminder | Invoice {{invoice_number}}',
            contact_email: 'sales@cncvmcerp.com',
            contact_website: 'www.cncvmcerp.com',
            updated_by: adminUser?.id || null,
          },
          { transaction }
        );
      }

      // Suppress unused variable warnings
      void cust2;
      void usersByUsername;

      await transaction.commit();
      console.log('Seeded CNC & VMC demo masters and sample Route Card.');
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  },

  async down() {
    await models.RouteCard.destroy({ where: { route_card_no: 'RC-202601-0001' } });
    await models.Customer.destroy({ where: { customer_code: ['CUS-000001', 'CUS-000002'] } });
  },
};
