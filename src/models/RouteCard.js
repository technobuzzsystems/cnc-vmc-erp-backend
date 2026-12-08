const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RouteCard = sequelize.define(
  'RouteCard',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_card_no: { type: DataTypes.STRING(50), allowNull: false, unique: true },
    customer_id: { type: DataTypes.INTEGER, allowNull: true },
    customer_name: { type: DataTypes.STRING(200), allowNull: true },
    inquiry_id: { type: DataTypes.INTEGER, allowNull: true },
    estimation_id: { type: DataTypes.INTEGER, allowNull: true },
    quote_no: { type: DataTypes.STRING(80), allowNull: true },
    customer_po_no: { type: DataTypes.STRING(100), allowNull: true },
    customer_po_date: { type: DataTypes.DATEONLY, allowNull: true },
    po_file_url: { type: DataTypes.STRING(500), allowNull: true },
    part_name: { type: DataTypes.STRING(200), allowNull: false },
    part_number: { type: DataTypes.STRING(100), allowNull: true },
    drawing_no: { type: DataTypes.STRING(100), allowNull: true },
    drawing_rev: { type: DataTypes.STRING(30), allowNull: true },
    drawing_file_url: { type: DataTypes.STRING(500), allowNull: true },
    material_grade: { type: DataTypes.STRING(100), allowNull: true },
    quantity: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    good_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    rework_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    rejected_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    priority: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Normal' },
    due_date: { type: DataTypes.DATEONLY, allowNull: true },
    current_stage: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'QUOTE_PO' },
    process_sequence: { type: DataTypes.JSON, allowNull: true },
    status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'ACTIVE' },

    // Stage 2: Raw Material + Incoming QC Gate
    rm_stock_id: { type: DataTypes.INTEGER, allowNull: true },
    rm_heat_number: { type: DataTypes.STRING(100), allowNull: true },
    rm_batch_number: { type: DataTypes.STRING(100), allowNull: true },
    rm_test_cert_no: { type: DataTypes.STRING(100), allowNull: true },
    rm_test_cert_url: { type: DataTypes.STRING(500), allowNull: true },
    rm_issued_qty: { type: DataTypes.DECIMAL(12, 3), allowNull: true },
    rm_unit_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    rm_total_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    rm_issued_at: { type: DataTypes.DATE, allowNull: true },
    rm_vendor_po_id: { type: DataTypes.INTEGER, allowNull: true },
    rm_qc_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },

    // Stage 3: Heat Treatment (Optional • In-House / Outsourced IN-OUT + 5 sub-processes)
    heat_treatment_required: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    heat_treatment_mode: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'IN_HOUSE' }, // IN_HOUSE | VENDOR
    heat_treatment_vendor_id: { type: DataTypes.INTEGER, allowNull: true },
    heat_treatment_department: { type: DataTypes.STRING(150), allowNull: true },
    heat_treatment_challan_no: { type: DataTypes.STRING(80), allowNull: true },
    heat_treatment_out_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    heat_treatment_in_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    heat_treatment_sent_at: { type: DataTypes.DATE, allowNull: true },
    heat_treatment_returned_at: { type: DataTypes.DATE, allowNull: true },
    heat_treatment_cert_no: { type: DataTypes.STRING(100), allowNull: true },
    heat_treatment_cert_url: { type: DataTypes.STRING(500), allowNull: true },
    heat_treatment_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    heat_treatment_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },
    heat_treatment_out_remarks: { type: DataTypes.TEXT, allowNull: true },
    heat_treatment_in_remarks: { type: DataTypes.TEXT, allowNull: true },

    // Stage 4: Rusting (Optional • In-House / Outsourced IN-OUT)
    rusting_required: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    rusting_type: { type: DataTypes.STRING(80), allowNull: true, defaultValue: 'Anti-Rust Oil Dip' },
    rusting_mode: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'IN_HOUSE' }, // IN_HOUSE | VENDOR
    rusting_vendor_id: { type: DataTypes.INTEGER, allowNull: true },
    rusting_department: { type: DataTypes.STRING(150), allowNull: true },
    rusting_challan_no: { type: DataTypes.STRING(80), allowNull: true },
    rusting_out_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    rusting_in_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    rusting_sent_at: { type: DataTypes.DATE, allowNull: true },
    rusting_received_at: { type: DataTypes.DATE, allowNull: true },
    rusting_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    rusting_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'SKIPPED' },
    rusting_out_remarks: { type: DataTypes.TEXT, allowNull: true },
    rusting_in_remarks: { type: DataTypes.TEXT, allowNull: true },

    // Legacy columns preserved for DB compatibility (unused)
    roughing_machine_id: { type: DataTypes.INTEGER, allowNull: true },
    roughing_operator_id: { type: DataTypes.INTEGER, allowNull: true },
    roughing_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },
    roughing_started_at: { type: DataTypes.DATE, allowNull: true },
    roughing_completed_at: { type: DataTypes.DATE, allowNull: true },
    roughing_run_time_mins: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    roughing_output_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    roughing_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },

    // Stage 5: CNC Machining + CNC QC Gate (optional per job; existing cards stay required)
    cnc_required: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    cnc_machine_id: { type: DataTypes.INTEGER, allowNull: true },
    cnc_operator_id: { type: DataTypes.INTEGER, allowNull: true },
    cnc_program_no: { type: DataTypes.STRING(100), allowNull: true },
    cnc_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },
    cnc_started_at: { type: DataTypes.DATE, allowNull: true },
    cnc_completed_at: { type: DataTypes.DATE, allowNull: true },
    cnc_run_time_mins: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    cnc_output_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    cnc_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    cnc_qc_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },

    // Stage 6: VMC Machining + VMC QC Gate (optional per job; existing cards stay required)
    vmc_required: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    vmc_machine_id: { type: DataTypes.INTEGER, allowNull: true },
    vmc_operator_id: { type: DataTypes.INTEGER, allowNull: true },
    vmc_program_no: { type: DataTypes.STRING(100), allowNull: true },
    vmc_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },
    vmc_started_at: { type: DataTypes.DATE, allowNull: true },
    vmc_completed_at: { type: DataTypes.DATE, allowNull: true },
    vmc_run_time_mins: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    vmc_output_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    vmc_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    vmc_qc_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },

    // Stage 7: Coating (Optional • In-House / Outsourced IN-OUT)
    coating_required: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    coating_type: { type: DataTypes.STRING(80), allowNull: true, defaultValue: 'Black Oxide' },
    coating_mode: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'VENDOR' }, // IN_HOUSE | VENDOR
    coating_vendor_id: { type: DataTypes.INTEGER, allowNull: true },
    coating_department: { type: DataTypes.STRING(150), allowNull: true },
    coating_challan_no: { type: DataTypes.STRING(80), allowNull: true },
    coating_batch_no: { type: DataTypes.STRING(80), allowNull: true },
    coating_out_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    coating_in_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    coating_completed_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    coating_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    coating_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },
    coating_sent_at: { type: DataTypes.DATE, allowNull: true },
    coating_received_at: { type: DataTypes.DATE, allowNull: true },
    coating_out_remarks: { type: DataTypes.TEXT, allowNull: true },
    coating_in_remarks: { type: DataTypes.TEXT, allowNull: true },

    // Stage 8: Final Inspection
    final_qc_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },
    final_inspection_cert_no: { type: DataTypes.STRING(80), allowNull: true },
    final_signoff_by: { type: DataTypes.INTEGER, allowNull: true },
    final_signoff_name: { type: DataTypes.STRING(120), allowNull: true },
    final_signoff_at: { type: DataTypes.DATE, allowNull: true },

    // Stage 9: Marking
    marking_type: { type: DataTypes.STRING(80), allowNull: true, defaultValue: 'Laser Marking' },
    marking_text: { type: DataTypes.STRING(250), allowNull: true },
    marking_serial_from: { type: DataTypes.STRING(80), allowNull: true },
    marking_serial_to: { type: DataTypes.STRING(80), allowNull: true },
    marking_qr_data: { type: DataTypes.TEXT, allowNull: true },
    marking_completed_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    marking_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    marking_by: { type: DataTypes.INTEGER, allowNull: true },
    marking_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },
    marking_completed_at: { type: DataTypes.DATE, allowNull: true },

    // Stage 10: Dispatch & Billing
    invoice_id: { type: DataTypes.INTEGER, allowNull: true },
    invoice_no: { type: DataTypes.STRING(80), allowNull: true },
    packing_list_no: { type: DataTypes.STRING(80), allowNull: true },
    challan_no: { type: DataTypes.STRING(80), allowNull: true },
    gate_pass_no: { type: DataTypes.STRING(80), allowNull: true },
    transporter_name: { type: DataTypes.STRING(150), allowNull: true },
    vehicle_no: { type: DataTypes.STRING(60), allowNull: true },
    dispatch_operator_id: { type: DataTypes.INTEGER, allowNull: true },
    dispatch_assigned_at: { type: DataTypes.DATE, allowNull: true },
    dispatch_status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },
    dispatched_at: { type: DataTypes.DATE, allowNull: true },
    completed_at: { type: DataTypes.DATE, allowNull: true },

    // Costing & Pricing Summary (Actual vs Estimated)
    unit_price: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    quoted_total: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    estimated_total_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    actual_total_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    rework_scrap_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },

    remarks: { type: DataTypes.TEXT, allowNull: true },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  {
    tableName: 'route_cards',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RouteCard;
