'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('job_card_stop_logs', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      job_card_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'job_cards',
          key: 'id'
        },
        onDelete: 'CASCADE'
      },
      stage: {
        type: Sequelize.ENUM('Cutting', 'Bending'),
        allowNull: false
      },
      stop_reason: {
        type: Sequelize.STRING(100),
        allowNull: false
      },
      stop_reason_note: {
        type: Sequelize.TEXT,
        allowNull: true
      },
      stopped_at: {
        type: Sequelize.DATE,
        allowNull: false
      },
      stopped_by: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id'
        },
        onDelete: 'SET NULL'
      },
      resumed_at: {
        type: Sequelize.DATE,
        allowNull: true
      },
      resumed_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'users',
          key: 'id'
        },
        onDelete: 'SET NULL'
      },
      created_at: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updated_at: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.dropTable('job_card_stop_logs');
  }
};
