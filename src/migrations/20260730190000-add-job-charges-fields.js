'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'charge_qty', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'unit_price', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'charges_amount', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'charges_marked_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'charges_marked_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('job_cards', 'charges_marked_by');
    await queryInterface.removeColumn('job_cards', 'charges_marked_at');
    await queryInterface.removeColumn('job_cards', 'charges_amount');
    await queryInterface.removeColumn('job_cards', 'unit_price');
    await queryInterface.removeColumn('job_cards', 'charge_qty');
  },
};
