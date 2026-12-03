'use strict';

/**
 * Migration:
 * - Heat Treatment: Optional + In-House / Outsourced IN & OUT entry fields
 * - Stage 4: Rename Roughing -> Rusting (Optional + In-House / Outsourced IN & OUT entry fields)
 * - Coating: Optional + In-House / Outsourced IN & OUT entry fields
 * - Add 'Rusting' to machines.type ENUM & rusting_cost to estimations
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Add Heat Treatment In/Out columns to route_cards
    await queryInterface.addColumn('route_cards', 'heat_treatment_department', {
      type: Sequelize.STRING(150),
      allowNull: true,
    });
    await queryInterface.addColumn('route_cards', 'heat_treatment_out_qty', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
    await queryInterface.addColumn('route_cards', 'heat_treatment_in_qty', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
    await queryInterface.addColumn('route_cards', 'heat_treatment_out_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn('route_cards', 'heat_treatment_in_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    // 2. Add Rusting (optional + In/Out) columns to route_cards
    await queryInterface.addColumn('route_cards', 'rusting_required', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addColumn('route_cards', 'rusting_type', {
      type: Sequelize.STRING(80),
      allowNull: true,
      defaultValue: 'Anti-Rust Oil Dip',
    });
    await queryInterface.addColumn('route_cards', 'rusting_mode', {
      type: Sequelize.STRING(20),
      allowNull: false,
      defaultValue: 'IN_HOUSE',
    });
    await queryInterface.addColumn('route_cards', 'rusting_vendor_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'vendor_master', key: 'id' },
      onDelete: 'SET NULL',
    });
    await queryInterface.addColumn('route_cards', 'rusting_department', {
      type: Sequelize.STRING(150),
      allowNull: true,
    });
    await queryInterface.addColumn('route_cards', 'rusting_challan_no', {
      type: Sequelize.STRING(80),
      allowNull: true,
    });
    await queryInterface.addColumn('route_cards', 'rusting_out_qty', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
    await queryInterface.addColumn('route_cards', 'rusting_in_qty', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
    await queryInterface.addColumn('route_cards', 'rusting_sent_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.addColumn('route_cards', 'rusting_received_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.addColumn('route_cards', 'rusting_cost', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0,
    });
    await queryInterface.addColumn('route_cards', 'rusting_status', {
      type: Sequelize.STRING(30),
      allowNull: false,
      defaultValue: 'SKIPPED',
    });
    await queryInterface.addColumn('route_cards', 'rusting_out_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn('route_cards', 'rusting_in_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    // 3. Add Coating optional + In/Out columns to route_cards
    await queryInterface.addColumn('route_cards', 'coating_required', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    });
    await queryInterface.addColumn('route_cards', 'coating_department', {
      type: Sequelize.STRING(150),
      allowNull: true,
    });
    await queryInterface.addColumn('route_cards', 'coating_out_qty', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
    await queryInterface.addColumn('route_cards', 'coating_in_qty', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
    await queryInterface.addColumn('route_cards', 'coating_out_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn('route_cards', 'coating_in_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    // 4. Add rusting_cost to estimations
    await queryInterface.addColumn('estimations', 'rusting_cost', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
    });

    // 5. Update machines ENUM to include 'Rusting' & migrate existing Roughing records
    await queryInterface.sequelize.query(
      `DO $$ BEGIN ALTER TYPE "enum_machines_type" ADD VALUE IF NOT EXISTS 'Rusting'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`
    );
    await queryInterface.sequelize.query(
      `UPDATE route_cards SET current_stage = 'RUSTING' WHERE current_stage = 'ROUGHING';`
    );
    await queryInterface.sequelize.query(
      `UPDATE route_cards SET coating_required = false, coating_status = 'SKIPPED' WHERE coating_type IS NULL OR coating_type = 'None';`
    );
    await queryInterface.sequelize.query(
      `UPDATE machines SET type = 'Rusting', name = 'Anti-Rust & Pickling Bay R-01' WHERE type = 'Roughing';`
    );
    await queryInterface.sequelize.query(
      `UPDATE permissions SET name = 'Rusting Manage', description = 'Log Rusting In-House / Outsourced IN-OUT entries' WHERE permission_code = 'workflow.roughing.manage';`
    );
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('estimations', 'rusting_cost');
    const cols = [
      'heat_treatment_department',
      'heat_treatment_out_qty',
      'heat_treatment_in_qty',
      'heat_treatment_out_remarks',
      'heat_treatment_in_remarks',
      'rusting_required',
      'rusting_type',
      'rusting_mode',
      'rusting_vendor_id',
      'rusting_department',
      'rusting_challan_no',
      'rusting_out_qty',
      'rusting_in_qty',
      'rusting_sent_at',
      'rusting_received_at',
      'rusting_cost',
      'rusting_status',
      'rusting_out_remarks',
      'rusting_in_remarks',
      'coating_required',
      'coating_department',
      'coating_out_qty',
      'coating_in_qty',
      'coating_out_remarks',
      'coating_in_remarks',
    ];
    for (const col of cols) {
      await queryInterface.removeColumn('route_cards', col);
    }
  },
};
