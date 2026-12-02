'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('job_card_attachments', {
      id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      job_card_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'job_cards', key: 'id' },
        onDelete: 'CASCADE',
      },
      attachment_type: {
        type: Sequelize.STRING(30),
        allowNull: false,
      },
      filename: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },
      file_path: {
        type: Sequelize.STRING(500),
        allowNull: false,
      },
      file_size: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      uploaded_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
      },
    });

    await queryInterface.addIndex('job_card_attachments', ['job_card_id']);
    await queryInterface.addIndex('job_card_attachments', ['job_card_id', 'attachment_type']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('job_card_attachments');
  },
};
