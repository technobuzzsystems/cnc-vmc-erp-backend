'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('inquiries', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      inquiry_code: { type: Sequelize.STRING(30), allowNull: false, unique: true },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'customers', key: 'id' },
        onDelete: 'SET NULL',
      },
      company_name: { type: Sequelize.STRING(200), allowNull: true },
      customer_name: { type: Sequelize.STRING(150), allowNull: true },
      mobile: { type: Sequelize.STRING(20), allowNull: true },
      email: { type: Sequelize.STRING, allowNull: true },
      gst_number: { type: Sequelize.STRING(20), allowNull: true },
      address: { type: Sequelize.TEXT, allowNull: true },
      part_name: { type: Sequelize.STRING(200), allowNull: true },
      part_number: { type: Sequelize.STRING(100), allowNull: true },
      material_grade: { type: Sequelize.STRING(100), allowNull: true },
      quantity: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      revision_no: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      valid_until: { type: Sequelize.DATEONLY, allowNull: true },
      customer_po_no: { type: Sequelize.STRING(100), allowNull: true },
      customer_po_date: { type: Sequelize.DATEONLY, allowNull: true },
      customer_po_file_url: { type: Sequelize.STRING(500), allowNull: true },
      source: { type: Sequelize.ENUM('Email', 'WhatsApp', 'Manual'), allowNull: false, defaultValue: 'Manual' },
      status: {
        type: Sequelize.ENUM('Draft', 'Received', 'Estimated', 'Quoted', 'Revised', 'Approved', 'Converted', 'Rejected', 'Closed'),
        allowNull: false,
        defaultValue: 'Draft',
      },
      notes: { type: Sequelize.TEXT, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('drawings', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      drawing_code: { type: Sequelize.STRING(20), allowNull: false, unique: true },
      inquiry_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'inquiries', key: 'id' },
        onDelete: 'CASCADE',
      },
      filename: { type: Sequelize.STRING, allowNull: false },
      file_path: { type: Sequelize.STRING, allowNull: false },
      file_type: { type: Sequelize.STRING, allowNull: false },
      version: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      is_approved: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      approved_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('estimations', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      estimation_code: { type: Sequelize.STRING(30), allowNull: false, unique: true },
      inquiry_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'inquiries', key: 'id' },
        onDelete: 'CASCADE',
      },
      drawing_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'drawings', key: 'id' },
        onDelete: 'SET NULL',
      },
      revision_no: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      quantity: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      rm_weight_kg: { type: Sequelize.DECIMAL(12, 3), allowNull: false, defaultValue: 0 },
      rm_rate_per_kg: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
      material_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      heat_treatment_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      roughing_hours: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0.0 },
      roughing_rate: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      roughing_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      cnc_hours: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0.0 },
      cnc_rate: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      cnc_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      vmc_hours: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0.0 },
      vmc_rate: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      vmc_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      coating_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      marking_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      overhead_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      total_estimated_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      profit_margin_pct: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 20.0 },
      quoted_price: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      unit_price: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
      remarks: { type: Sequelize.TEXT, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('estimations');
    await queryInterface.dropTable('drawings');
    await queryInterface.dropTable('inquiries');
  },
};
