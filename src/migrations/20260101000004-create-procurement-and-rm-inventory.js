'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('purchase_orders', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      po_number: { type: Sequelize.STRING, allowNull: false, unique: true },
      vendor_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'vendor_master', key: 'id' },
        onDelete: 'RESTRICT',
      },
      po_date: { type: Sequelize.DATEONLY, allowNull: false },
      expected_delivery_date: { type: Sequelize.DATEONLY, allowNull: true },
      remarks: { type: Sequelize.TEXT, allowNull: true },
      status: { type: Sequelize.ENUM('Ordered', 'Partial', 'Received'), allowNull: false, defaultValue: 'Ordered' },
      subtotal: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      total_gst: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      grand_total: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('purchase_order_items', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      purchase_order_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'purchase_orders', key: 'id' },
        onDelete: 'CASCADE',
      },
      item_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'item_master', key: 'id' },
        onDelete: 'RESTRICT',
      },
      item_name: { type: Sequelize.STRING, allowNull: false },
      unit_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'unit_master', key: 'id' },
        onDelete: 'RESTRICT',
      },
      material_grade: { type: Sequelize.STRING(80), allowNull: true },
      shape: { type: Sequelize.STRING(60), allowNull: true },
      dimensions: { type: Sequelize.STRING(120), allowNull: true },
      quantity: { type: Sequelize.DECIMAL(14, 3), allowNull: false },
      quantity_received: { type: Sequelize.DECIMAL(14, 3), allowNull: false, defaultValue: 0 },
      quantity_accepted: { type: Sequelize.DECIMAL(14, 3), allowNull: false, defaultValue: 0 },
      quantity_rejected: { type: Sequelize.DECIMAL(14, 3), allowNull: false, defaultValue: 0 },
      quantity_returned: { type: Sequelize.DECIMAL(14, 3), allowNull: false, defaultValue: 0 },
      receive_closed: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      last_purchase_price: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      current_purchase_price: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      gst_applicable: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      gst_percentage: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
      cgst_pct: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
      sgst_pct: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
      igst_pct: { type: Sequelize.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
      amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      cgst_amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      sgst_amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      igst_amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      total_gst: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      grand_total: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('raw_material_stocks', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      material_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'material_master', key: 'id' },
        onDelete: 'SET NULL',
      },
      material_name: { type: Sequelize.STRING(150), allowNull: false },
      grade: { type: Sequelize.STRING(80), allowNull: false },
      shape: { type: Sequelize.STRING(60), allowNull: false, defaultValue: 'Round Bar' },
      dimensions: { type: Sequelize.STRING(120), allowNull: true },
      heat_number: { type: Sequelize.STRING(100), allowNull: false },
      batch_number: { type: Sequelize.STRING(100), allowNull: true },
      supplier_vendor_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'vendor_master', key: 'id' },
        onDelete: 'SET NULL',
      },
      purchase_order_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'purchase_orders', key: 'id' },
        onDelete: 'SET NULL',
      },
      quantity_available: { type: Sequelize.DECIMAL(12, 3), allowNull: false, defaultValue: 0 },
      min_stock_level: { type: Sequelize.DECIMAL(12, 3), allowNull: false, defaultValue: 0 },
      weight_kg: { type: Sequelize.DECIMAL(12, 3), allowNull: true, defaultValue: 0 },
      unit_cost: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
      unit: { type: Sequelize.STRING(30), allowNull: false, defaultValue: 'KG' },
      location: { type: Sequelize.STRING(100), allowNull: true },
      test_cert_no: { type: Sequelize.STRING(100), allowNull: true },
      test_cert_url: { type: Sequelize.STRING(500), allowNull: true },
      status: { type: Sequelize.STRING(30), allowNull: false, defaultValue: 'AVAILABLE' },
      remarks: { type: Sequelize.TEXT, allowNull: true },
      created_by: { type: Sequelize.INTEGER, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('raw_material_stock_ledgers', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      rm_stock_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'raw_material_stocks', key: 'id' },
        onDelete: 'CASCADE',
      },
      transaction_type: { type: Sequelize.ENUM('IN', 'OUT', 'RETURN', 'ADJUSTMENT'), allowNull: false },
      quantity: { type: Sequelize.DECIMAL(12, 3), allowNull: false },
      weight_kg: { type: Sequelize.DECIMAL(12, 3), allowNull: true, defaultValue: 0 },
      balance_after: { type: Sequelize.DECIMAL(12, 3), allowNull: false, defaultValue: 0 },
      heat_number: { type: Sequelize.STRING(100), allowNull: true },
      reference_type: { type: Sequelize.STRING(50), allowNull: true },
      reference_id: { type: Sequelize.INTEGER, allowNull: true },
      remarks: { type: Sequelize.TEXT, allowNull: true },
      created_by: { type: Sequelize.INTEGER, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.createTable('purchase_order_receipt_logs', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      purchase_order_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'purchase_orders', key: 'id' },
        onDelete: 'CASCADE',
      },
      purchase_order_item_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'purchase_order_items', key: 'id' },
        onDelete: 'CASCADE',
      },
      material_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'material_master', key: 'id' },
        onDelete: 'SET NULL',
      },
      rm_stock_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'raw_material_stocks', key: 'id' },
        onDelete: 'SET NULL',
      },
      material_grade: { type: Sequelize.STRING(80), allowNull: true },
      shape: { type: Sequelize.STRING(60), allowNull: true },
      dimensions: { type: Sequelize.STRING(120), allowNull: true },
      heat_number: { type: Sequelize.STRING(100), allowNull: true },
      batch_number: { type: Sequelize.STRING(100), allowNull: true },
      test_cert_no: { type: Sequelize.STRING(100), allowNull: true },
      weight_kg: { type: Sequelize.DECIMAL(12, 3), allowNull: true, defaultValue: 0 },
      quantity_ordered: { type: Sequelize.DECIMAL(14, 3), allowNull: false },
      quantity_received_before: { type: Sequelize.DECIMAL(14, 3), allowNull: false, defaultValue: 0 },
      quantity_received_now: { type: Sequelize.DECIMAL(14, 3), allowNull: false },
      quantity_received_after: { type: Sequelize.DECIMAL(14, 3), allowNull: false },
      quantity_accepted: { type: Sequelize.DECIMAL(14, 3), allowNull: false, defaultValue: 0 },
      quantity_rejected: { type: Sequelize.DECIMAL(14, 3), allowNull: false, defaultValue: 0 },
      quantity_returned: { type: Sequelize.DECIMAL(14, 3), allowNull: false, defaultValue: 0 },
      rejection_reason: { type: Sequelize.TEXT, allowNull: true },
      return_reason: { type: Sequelize.TEXT, allowNull: true },
      variance_type: { type: Sequelize.ENUM('NONE', 'LESS', 'MORE', 'SPEC_CHANGE'), allowNull: false, defaultValue: 'NONE' },
      discrepancy_reason: { type: Sequelize.TEXT, allowNull: true },
      is_final: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      created_by: { type: Sequelize.INTEGER, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('purchase_order_receipt_logs');
    await queryInterface.dropTable('raw_material_stock_ledgers');
    await queryInterface.dropTable('raw_material_stocks');
    await queryInterface.dropTable('purchase_order_items');
    await queryInterface.dropTable('purchase_orders');
  },
};
