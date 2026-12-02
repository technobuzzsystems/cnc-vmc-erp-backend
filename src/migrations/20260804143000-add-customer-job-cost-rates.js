'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('customers', 'material_rate', {
      type: Sequelize.DECIMAL(18, 8),
      allowNull: true,
      comment: 'Customer material rate ₹/Kg',
    });
    await queryInterface.addColumn('customers', 'cutting_rate', {
      type: Sequelize.DECIMAL(18, 8),
      allowNull: true,
      comment: 'Cutting rate ₹ per mm × thickness',
    });
    await queryInterface.addColumn('customers', 'punch_rate', {
      type: Sequelize.DECIMAL(18, 8),
      allowNull: true,
      comment: 'Punch rate ₹ per punch',
    });
    await queryInterface.addColumn('customers', 'bend_rate', {
      type: Sequelize.DECIMAL(18, 8),
      allowNull: true,
      comment: 'Bend rate ₹ per bend',
    });

    await queryInterface.addColumn('job_cards', 'part_length_mm', {
      type: Sequelize.DECIMAL(10, 3),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'part_width_mm', {
      type: Sequelize.DECIMAL(10, 3),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'material_weight_kg', {
      type: Sequelize.DECIMAL(12, 6),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'material_cost', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'cutting_cost', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'punch_cost', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'bending_cost', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'total_job_cost', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'cost_calculated_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('job_cards', 'cost_calculated_at');
    await queryInterface.removeColumn('job_cards', 'total_job_cost');
    await queryInterface.removeColumn('job_cards', 'bending_cost');
    await queryInterface.removeColumn('job_cards', 'punch_cost');
    await queryInterface.removeColumn('job_cards', 'cutting_cost');
    await queryInterface.removeColumn('job_cards', 'material_cost');
    await queryInterface.removeColumn('job_cards', 'material_weight_kg');
    await queryInterface.removeColumn('job_cards', 'part_width_mm');
    await queryInterface.removeColumn('job_cards', 'part_length_mm');
    await queryInterface.removeColumn('customers', 'bend_rate');
    await queryInterface.removeColumn('customers', 'punch_rate');
    await queryInterface.removeColumn('customers', 'cutting_rate');
    await queryInterface.removeColumn('customers', 'material_rate');
  },
};
