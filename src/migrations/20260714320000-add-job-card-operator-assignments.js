'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'machine_operator_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    await queryInterface.addColumn('job_cards', 'bending_operator_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    await queryInterface.addColumn('job_cards', 'programmer_user_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    await queryInterface.addColumn('job_cards', 'assigned_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    await queryInterface.addColumn('job_cards', 'assigned_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.addIndex('job_cards', ['machine_operator_id'], {
      name: 'job_cards_machine_operator_id_idx',
    });
    await queryInterface.addIndex('job_cards', ['bending_operator_id'], {
      name: 'job_cards_bending_operator_id_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('job_cards', 'job_cards_bending_operator_id_idx');
    await queryInterface.removeIndex('job_cards', 'job_cards_machine_operator_id_idx');
    await queryInterface.removeColumn('job_cards', 'assigned_at');
    await queryInterface.removeColumn('job_cards', 'assigned_by');
    await queryInterface.removeColumn('job_cards', 'programmer_user_id');
    await queryInterface.removeColumn('job_cards', 'bending_operator_id');
    await queryInterface.removeColumn('job_cards', 'machine_operator_id');
  },
};
