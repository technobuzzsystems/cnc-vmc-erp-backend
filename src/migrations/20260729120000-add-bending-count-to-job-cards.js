'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tableInfo = await queryInterface.describeTable('job_cards');

    if (!tableInfo.cutting_quantity) {
      await queryInterface.addColumn('job_cards', 'cutting_quantity', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }

    if (!tableInfo.bending_count) {
      await queryInterface.addColumn('job_cards', 'bending_count', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }

    if (!tableInfo.actual_parts_bent) {
      await queryInterface.addColumn('job_cards', 'actual_parts_bent', {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }

    if (!tableInfo.actual_bends_per_part) {
      await queryInterface.addColumn('job_cards', 'actual_bends_per_part', {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }

    if (!tableInfo.bending_qc_deviation_reason) {
      await queryInterface.addColumn('job_cards', 'bending_qc_deviation_reason', {
        type: Sequelize.STRING(100),
        allowNull: true,
      });
    }
  },

  down: async (queryInterface, Sequelize) => {
    const tableInfo = await queryInterface.describeTable('job_cards');
    
    if (tableInfo.cutting_quantity) {
      await queryInterface.removeColumn('job_cards', 'cutting_quantity');
    }
    if (tableInfo.bending_count) {
      await queryInterface.removeColumn('job_cards', 'bending_count');
    }
    if (tableInfo.actual_parts_bent) {
      await queryInterface.removeColumn('job_cards', 'actual_parts_bent');
    }
    if (tableInfo.actual_bends_per_part) {
      await queryInterface.removeColumn('job_cards', 'actual_bends_per_part');
    }
    if (tableInfo.bending_qc_deviation_reason) {
      await queryInterface.removeColumn('job_cards', 'bending_qc_deviation_reason');
    }
  }
};
