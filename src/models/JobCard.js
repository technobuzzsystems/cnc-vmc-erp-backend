const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const JobCard = sequelize.define('JobCard', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  job_number: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  customer_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  drawing_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  programmer_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  auto_card_drawing: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  with_material: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  material_name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  thickness_mm: {
    type: DataTypes.DECIMAL(6, 2),
    allowNull: false,
  },
  actual_parts_bent: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  actual_bends_per_part: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  bending_qc_deviation_reason: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  gas_type: {
    type: DataTypes.ENUM('Oxygen', 'Nitrogen', 'Air'),
    allowNull: false,
    defaultValue: 'Oxygen',
  },
  machine_no: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  machine_operator: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  machine_operator_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  bending_required: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  bending_drawing_attached: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  bending_operator: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  bending_operator_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  programmer_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  assigned_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  assigned_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  date_of_dispatch: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING(30),
    allowNull: false,
    defaultValue: 'Pending',
  },
  is_paused: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  priority: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'Normal',
  },
  pause_reason: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  pause_reason_note: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  cutting_started_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  cutting_completed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  cutting_qc_status: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  fabrication_required: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  fabrication_qty: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  powder_coating_required: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  powder_coating_qty: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  cutting_qc_reject_reason: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  cutting_qc_reject_note: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  cutting_qc_passed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  cutting_qc_rejected_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  bending_machine_no: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  bending_started_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  bending_completed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  bending_qc_status: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  bending_qc_reject_reason: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  bending_qc_reject_note: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  bending_qc_passed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  bending_qc_rejected_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  customer_challan_no: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  with_po: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  our_bill_challan: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  customer_po_no: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  billing_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  dispatch_status: {
    type: DataTypes.STRING(30),
    allowNull: true,
  },
  dispatch_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  dispatch_user: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  dispatch_assigned_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  dispatch_assigned_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  tax_invoice_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  billing_status: {
    type: DataTypes.STRING(30),
    allowNull: false,
    defaultValue: 'UNBILLED',
  },
  delivery_challan_invoice_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  challan_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  challan_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  vehicle_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  driver_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  transporter_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  lr_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  challan_remarks: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  dispatched_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  job_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  is_draft: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  ready_for_cutting: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  designer_released_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  customer_email: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  customer_mobile: {
    type: DataTypes.STRING(50),
    allowNull: true,
  },
  customer_address: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  invoice_number: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  invoice_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  bill_number: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  bill_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  cutting_status: {
    type: DataTypes.STRING(30),
    allowNull: true,
  },
  cutting_remarks: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  bending_status: {
    type: DataTypes.STRING(30),
    allowNull: true,
  },
  bending_remarks: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  cutting_qc_remarks: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  bending_qc_remarks: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  cutting_qc_actual_qty: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  cutting_qc_qty_deviation_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  cutting_qc_quality_check_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  cutting_qc_quality_check_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  cutting_qc_material_name: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  cutting_qc_thickness_mm: {
    type: DataTypes.DECIMAL(6, 2),
    allowNull: true,
  },
  bending_qc_actual_strokes: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  bending_qc_stroke_deviation_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  bending_qc_quality_check_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  bending_qc_quality_check_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  is_qc_blocked: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  qc_block_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  qc_block_stage: {
    type: DataTypes.STRING(50),
    allowNull: true,
  },
  qc_blocked_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  qc_blocked_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  qc_unblocked_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  qc_unblocked_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  charge_qty: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  unit_price: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  charges_amount: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  charges_marked_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  charges_marked_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  part_length_mm: {
    type: DataTypes.DECIMAL(10, 3),
    allowNull: true,
  },
  part_width_mm: {
    type: DataTypes.DECIMAL(10, 3),
    allowNull: true,
  },
  material_weight_kg: {
    type: DataTypes.DECIMAL(12, 6),
    allowNull: true,
  },
  material_cost: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  cutting_cost: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  punch_cost: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  bending_cost: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  total_job_cost: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  cost_calculated_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'job_cards',
});

module.exports = JobCard;
