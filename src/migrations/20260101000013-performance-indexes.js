'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_route_cards_stage_status ON route_cards (current_stage, status);',
      'CREATE INDEX IF NOT EXISTS idx_route_cards_customer_id ON route_cards (customer_id);',
      'CREATE INDEX IF NOT EXISTS idx_route_cards_created_at ON route_cards (created_at DESC);',
      'CREATE INDEX IF NOT EXISTS idx_ht_rc_step ON route_card_heat_treatments (route_card_id, step_order);',
      'CREATE INDEX IF NOT EXISTS idx_proc_mov_rc_type ON route_card_process_movements (route_card_id, process_type);',
      'CREATE INDEX IF NOT EXISTS idx_qc_logs_rc_id ON route_card_qc_logs (route_card_id);',
      'CREATE INDEX IF NOT EXISTS idx_op_logs_rc_stage ON route_card_operation_logs (route_card_id, stage);',
      'CREATE INDEX IF NOT EXISTS idx_rm_stock_grade_status ON raw_material_stocks (grade, status);',
    ];
    for (const sql of indexes) {
      await queryInterface.sequelize.query(sql);
    }
  },

  async down(queryInterface) {
    const names = [
      'idx_route_cards_stage_status',
      'idx_route_cards_customer_id',
      'idx_route_cards_created_at',
      'idx_ht_rc_step',
      'idx_proc_mov_rc_type',
      'idx_qc_logs_rc_id',
      'idx_op_logs_rc_stage',
      'idx_rm_stock_grade_status',
    ];
    for (const name of names) {
      await queryInterface.sequelize.query(`DROP INDEX IF EXISTS ${name};`);
    }
  },
};
