'use strict';

module.exports = {
  up: async (queryInterface) => {
    await queryInterface.sequelize.query(`
      UPDATE job_cards
      SET
        is_qc_blocked = true,
        qc_block_stage = CASE
          WHEN bending_qc_status = 'rejected' AND status IN ('Bending QC', 'Bending') THEN 'Bending QC'
          ELSE 'Cutting QC'
        END,
        qc_block_reason = COALESCE(
          qc_block_reason,
          CASE
            WHEN bending_qc_status = 'rejected' AND status IN ('Bending QC', 'Bending')
              THEN COALESCE(bending_qc_reject_reason, bending_qc_reject_note, 'QC rejected')
            ELSE COALESCE(cutting_qc_reject_reason, cutting_qc_reject_note, 'QC rejected')
          END
        ),
        qc_blocked_at = COALESCE(
          qc_blocked_at,
          CASE
            WHEN bending_qc_status = 'rejected' AND status IN ('Bending QC', 'Bending') THEN bending_qc_rejected_at
            ELSE cutting_qc_rejected_at
          END,
          updated_at
        )
      WHERE COALESCE(is_qc_blocked, false) = false
        AND status NOT IN ('Completed', 'Cancelled', 'Delivered')
        AND (
          (cutting_qc_status = 'rejected' AND status IN ('Cutting QC', 'Pending'))
          OR (bending_qc_status = 'rejected' AND status IN ('Bending QC', 'Bending'))
        )
    `);
  },

  down: async () => {
    // Existing rejected jobs may have been correctly blocked after this backfill.
  },
};
