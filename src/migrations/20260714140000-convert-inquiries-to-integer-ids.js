'use strict';

const CHILD_TABLES = ['drawings', 'estimations'];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      for (const table of CHILD_TABLES) {
        await queryInterface.sequelize.query(
          `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${table}_inquiry_id_fkey";`,
          { transaction }
        );
      }

      await queryInterface.addColumn(
        'inquiries',
        'id_int',
        {
          type: Sequelize.INTEGER,
          autoIncrement: true,
        },
        { transaction }
      );

      await queryInterface.addColumn(
        'inquiries',
        'inquiry_code',
        {
          type: Sequelize.STRING(20),
          allowNull: true,
        },
        { transaction }
      );

      await queryInterface.sequelize.query(
        `UPDATE inquiries SET inquiry_code = 'INQ-' || LPAD(id_int::text, 6, '0') WHERE inquiry_code IS NULL;`,
        { transaction }
      );

      await queryInterface.changeColumn(
        'inquiries',
        'inquiry_code',
        {
          type: Sequelize.STRING(20),
          allowNull: false,
        },
        { transaction }
      );

      for (const table of CHILD_TABLES) {
        await queryInterface.addColumn(
          table,
          'inquiry_id_int',
          {
            type: Sequelize.INTEGER,
            allowNull: true,
          },
          { transaction }
        );

        await queryInterface.sequelize.query(
          `UPDATE "${table}" AS child
           SET inquiry_id_int = inquiry.id_int
           FROM inquiries AS inquiry
           WHERE child.inquiry_id IS NOT NULL
             AND child.inquiry_id::text = inquiry.id::text;`,
          { transaction }
        );

        await queryInterface.removeColumn(table, 'inquiry_id', { transaction });
        await queryInterface.renameColumn(table, 'inquiry_id_int', 'inquiry_id', { transaction });

        await queryInterface.changeColumn(
          table,
          'inquiry_id',
          {
            type: Sequelize.INTEGER,
            allowNull: true,
          },
          { transaction }
        );
      }

      await queryInterface.removeConstraint('inquiries', 'inquiries_pkey', { transaction });
      await queryInterface.removeColumn('inquiries', 'id', { transaction });
      await queryInterface.renameColumn('inquiries', 'id_int', 'id', { transaction });

      await queryInterface.addConstraint('inquiries', {
        fields: ['id'],
        type: 'primary key',
        name: 'inquiries_pkey',
        transaction,
      });

      for (const table of CHILD_TABLES) {
        await queryInterface.addConstraint(table, {
          fields: ['inquiry_id'],
          type: 'foreign key',
          name: `${table}_inquiry_id_fkey`,
          references: {
            table: 'inquiries',
            field: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
          transaction,
        });
      }

      await queryInterface.addIndex('inquiries', ['inquiry_code'], {
        name: 'inquiries_inquiry_code_unique',
        unique: true,
        transaction,
      });

      await queryInterface.sequelize.query(
        `SELECT setval(pg_get_serial_sequence('inquiries', 'id'), COALESCE((SELECT MAX(id) FROM inquiries), 1));`,
        { transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error('Down migration not supported for inquiry integer ID conversion.');
  },
};
