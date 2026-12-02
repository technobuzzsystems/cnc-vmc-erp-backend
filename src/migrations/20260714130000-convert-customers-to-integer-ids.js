'use strict';

const CHILD_TABLES = ['inquiries', 'job_cards', 'invoices', 'payments'];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      for (const table of CHILD_TABLES) {
        await queryInterface.sequelize.query(
          `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${table}_customer_id_fkey";`,
          { transaction }
        );
      }

      await queryInterface.addColumn(
        'customers',
        'id_int',
        {
          type: Sequelize.INTEGER,
          autoIncrement: true,
        },
        { transaction }
      );

      await queryInterface.addColumn(
        'customers',
        'customer_code',
        {
          type: Sequelize.STRING(20),
          allowNull: true,
        },
        { transaction }
      );

      await queryInterface.sequelize.query(
        `UPDATE customers SET customer_code = 'CUS-' || LPAD(id_int::text, 6, '0') WHERE customer_code IS NULL;`,
        { transaction }
      );

      await queryInterface.changeColumn(
        'customers',
        'customer_code',
        {
          type: Sequelize.STRING(20),
          allowNull: false,
        },
        { transaction }
      );

      for (const table of CHILD_TABLES) {
        await queryInterface.addColumn(
          table,
          'customer_id_int',
          {
            type: Sequelize.INTEGER,
            allowNull: true,
          },
          { transaction }
        );

        await queryInterface.sequelize.query(
          `UPDATE "${table}" AS child
           SET customer_id_int = customer.id_int
           FROM customers AS customer
           WHERE child.customer_id::text = customer.id::text;`,
          { transaction }
        );

        await queryInterface.removeColumn(table, 'customer_id', { transaction });
        await queryInterface.renameColumn(table, 'customer_id_int', 'customer_id', { transaction });

        await queryInterface.changeColumn(
          table,
          'customer_id',
          {
            type: Sequelize.INTEGER,
            allowNull: false,
          },
          { transaction }
        );
      }

      await queryInterface.removeConstraint('customers', 'customers_pkey', { transaction });
      await queryInterface.removeColumn('customers', 'id', { transaction });
      await queryInterface.renameColumn('customers', 'id_int', 'id', { transaction });

      await queryInterface.addConstraint('customers', {
        fields: ['id'],
        type: 'primary key',
        name: 'customers_pkey',
        transaction,
      });

      for (const table of CHILD_TABLES) {
        await queryInterface.addConstraint(table, {
          fields: ['customer_id'],
          type: 'foreign key',
          name: `${table}_customer_id_fkey`,
          references: {
            table: 'customers',
            field: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'RESTRICT',
          transaction,
        });
      }

      await queryInterface.addIndex('customers', ['customer_code'], {
        name: 'customers_customer_code_unique',
        unique: true,
        transaction,
      });

      await queryInterface.addIndex('customers', ['mobile'], {
        name: 'customers_mobile_idx',
        transaction,
      });

      await queryInterface.sequelize.query(
        `SELECT setval(pg_get_serial_sequence('customers', 'id'), COALESCE((SELECT MAX(id) FROM customers), 1));`,
        { transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error('Down migration not supported for customer integer ID conversion.');
  },
};
