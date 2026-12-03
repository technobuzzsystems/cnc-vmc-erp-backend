'use strict';

/**
 * Backfills historical OUT and IN movements from `route_cards` into
 * `route_card_process_movements` for any Route Card that already logged
 * Heat Treatment, Rusting, or Coating OUT/IN before the ledger table was created.
 * Idempotent: skips any (route_card_id, process_type) that already has ledger entries.
 */
module.exports = {
  async up(queryInterface) {
    const [cards] = await queryInterface.sequelize.query(`
      SELECT
        rc.id,
        rc.route_card_no,
        rc.heat_treatment_mode, rc.heat_treatment_vendor_id, rc.heat_treatment_department,
        rc.heat_treatment_challan_no, rc.heat_treatment_out_qty, rc.heat_treatment_in_qty,
        rc.heat_treatment_sent_at, rc.heat_treatment_returned_at, rc.heat_treatment_cert_no,
        rc.heat_treatment_cost, rc.heat_treatment_out_remarks, rc.heat_treatment_in_remarks,
        hv.vendor_name AS ht_vendor_name,
        rc.rusting_type, rc.rusting_mode, rc.rusting_vendor_id, rc.rusting_department,
        rc.rusting_challan_no, rc.rusting_out_qty, rc.rusting_in_qty,
        rc.rusting_sent_at, rc.rusting_received_at, rc.rusting_cost,
        rc.rusting_out_remarks, rc.rusting_in_remarks,
        rv.vendor_name AS rusting_vendor_name,
        rc.coating_type, rc.coating_mode, rc.coating_vendor_id, rc.coating_department,
        rc.coating_challan_no, rc.coating_batch_no, rc.coating_out_qty, rc.coating_in_qty,
        rc.coating_completed_qty, rc.coating_sent_at, rc.coating_received_at, rc.coating_cost,
        rc.coating_out_remarks, rc.coating_in_remarks,
        cv.vendor_name AS coating_vendor_name
      FROM route_cards rc
      LEFT JOIN vendor_master hv ON hv.id = rc.heat_treatment_vendor_id
      LEFT JOIN vendor_master rv ON rv.id = rc.rusting_vendor_id
      LEFT JOIN vendor_master cv ON cv.id = rc.coating_vendor_id
    `);

    const [existing] = await queryInterface.sequelize.query(
      `SELECT DISTINCT route_card_id, process_type FROM route_card_process_movements`
    );
    const existingSet = new Set(existing.map((e) => `${e.route_card_id}:${e.process_type}`));

    const rowsToInsert = [];
    const now = new Date();

    for (const c of cards) {
      // 1. Heat Treatment
      const htOut = Number(c.heat_treatment_out_qty || 0);
      const htIn = Number(c.heat_treatment_in_qty || 0);
      if ((htOut > 0 || htIn > 0) && !existingSet.has(`${c.id}:HEAT_TREATMENT`)) {
        const mode = c.heat_treatment_mode || 'IN_HOUSE';
        const party = c.ht_vendor_name || c.heat_treatment_department || (mode === 'VENDOR' ? 'Outsourced Vendor' : 'In-House Heat Treat Furnace');
        if (htOut > 0) {
          rowsToInsert.push({
            route_card_id: c.id,
            process_type: 'HEAT_TREATMENT',
            direction: 'OUT',
            mode,
            vendor_id: c.heat_treatment_vendor_id || null,
            vendor_or_dept_name: party,
            sub_type: 'Heat Treatment',
            challan_no: c.heat_treatment_challan_no || `HT-MIG-${c.id}`,
            quantity: htOut,
            short_or_damaged_qty: 0,
            movement_date: c.heat_treatment_sent_at || now,
            cost: 0,
            remarks: c.heat_treatment_out_remarks || 'Backfilled OUT entry',
            performed_by_name: 'System',
            created_at: now,
            updated_at: now,
          });
        }
        if (htIn > 0) {
          rowsToInsert.push({
            route_card_id: c.id,
            process_type: 'HEAT_TREATMENT',
            direction: 'IN',
            mode,
            vendor_id: c.heat_treatment_vendor_id || null,
            vendor_or_dept_name: party,
            sub_type: 'Heat Treatment',
            challan_no: c.heat_treatment_challan_no || `HT-MIG-${c.id}`,
            quantity: htIn,
            short_or_damaged_qty: 0,
            movement_date: c.heat_treatment_returned_at || now,
            test_cert_or_batch_no: c.heat_treatment_cert_no || null,
            cost: Number(c.heat_treatment_cost || 0),
            remarks: c.heat_treatment_in_remarks || 'Backfilled IN entry',
            performed_by_name: 'System',
            created_at: now,
            updated_at: now,
          });
        }
      }

      // 2. Rusting
      const rOut = Number(c.rusting_out_qty || 0);
      const rIn = Number(c.rusting_in_qty || 0);
      if ((rOut > 0 || rIn > 0) && !existingSet.has(`${c.id}:RUSTING`)) {
        const mode = c.rusting_mode || 'IN_HOUSE';
        const party = c.rusting_vendor_name || c.rusting_department || (mode === 'VENDOR' ? 'Outsourced Vendor' : 'In-House Anti-Rust Bay');
        if (rOut > 0) {
          rowsToInsert.push({
            route_card_id: c.id,
            process_type: 'RUSTING',
            direction: 'OUT',
            mode,
            vendor_id: c.rusting_vendor_id || null,
            vendor_or_dept_name: party,
            sub_type: c.rusting_type || 'Anti-Rust Oil Dip',
            challan_no: c.rusting_challan_no || `RS-MIG-${c.id}`,
            quantity: rOut,
            short_or_damaged_qty: 0,
            movement_date: c.rusting_sent_at || now,
            cost: 0,
            remarks: c.rusting_out_remarks || 'Backfilled OUT entry',
            performed_by_name: 'System',
            created_at: now,
            updated_at: now,
          });
        }
        if (rIn > 0) {
          rowsToInsert.push({
            route_card_id: c.id,
            process_type: 'RUSTING',
            direction: 'IN',
            mode,
            vendor_id: c.rusting_vendor_id || null,
            vendor_or_dept_name: party,
            sub_type: c.rusting_type || 'Anti-Rust Oil Dip',
            challan_no: c.rusting_challan_no || `RS-MIG-${c.id}`,
            quantity: rIn,
            short_or_damaged_qty: 0,
            movement_date: c.rusting_received_at || now,
            cost: Number(c.rusting_cost || 0),
            remarks: c.rusting_in_remarks || 'Backfilled IN entry',
            performed_by_name: 'System',
            created_at: now,
            updated_at: now,
          });
        }
      }

      // 3. Coating
      const cOut = Number(c.coating_out_qty || 0);
      const cIn = Number(c.coating_in_qty || c.coating_completed_qty || 0);
      if ((cOut > 0 || cIn > 0) && !existingSet.has(`${c.id}:COATING`)) {
        const mode = c.coating_mode || 'VENDOR';
        const party = c.coating_vendor_name || c.coating_department || (mode === 'VENDOR' ? 'Outsourced Vendor' : 'In-House Coating Shop');
        if (cOut > 0) {
          rowsToInsert.push({
            route_card_id: c.id,
            process_type: 'COATING',
            direction: 'OUT',
            mode,
            vendor_id: c.coating_vendor_id || null,
            vendor_or_dept_name: party,
            sub_type: c.coating_type || 'Black Oxide',
            challan_no: c.coating_challan_no || `CT-MIG-${c.id}`,
            quantity: cOut,
            short_or_damaged_qty: 0,
            movement_date: c.coating_sent_at || now,
            cost: 0,
            remarks: c.coating_out_remarks || 'Backfilled OUT entry',
            performed_by_name: 'System',
            created_at: now,
            updated_at: now,
          });
        }
        if (cIn > 0) {
          rowsToInsert.push({
            route_card_id: c.id,
            process_type: 'COATING',
            direction: 'IN',
            mode,
            vendor_id: c.coating_vendor_id || null,
            vendor_or_dept_name: party,
            sub_type: c.coating_type || 'Black Oxide',
            challan_no: c.coating_challan_no || `CT-MIG-${c.id}`,
            quantity: cIn,
            short_or_damaged_qty: 0,
            movement_date: c.coating_received_at || now,
            test_cert_or_batch_no: c.coating_batch_no || null,
            cost: Number(c.coating_cost || 0),
            remarks: c.coating_in_remarks || 'Backfilled IN entry',
            performed_by_name: 'System',
            created_at: now,
            updated_at: now,
          });
        }
      }
    }

    if (rowsToInsert.length > 0) {
      await queryInterface.bulkInsert('route_card_process_movements', rowsToInsert);
    }
  },

  async down() {
    // No-op safe backfill rollback
  },
};
