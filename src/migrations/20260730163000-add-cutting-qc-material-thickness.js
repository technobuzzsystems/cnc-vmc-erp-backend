'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'cutting_qc_material_name', {
      type: Sequelize.STRING(100),
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'cutting_qc_thickness_mm', {
      type: Sequelize.DECIMAL(6, 2),
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('job_cards', 'cutting_qc_thickness_mm');
    await queryInterface.removeColumn('job_cards', 'cutting_qc_material_name');
  },
};
