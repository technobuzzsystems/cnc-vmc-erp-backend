'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.addColumn('invoices', 'invoice_date', {
        type: Sequelize.DATEONLY,
        allowNull: true,
      }, { transaction });

      await queryInterface.addColumn('invoices', 'due_date', {
        type: Sequelize.DATEONLY,
        allowNull: true,
      }, { transaction });

      await queryInterface.addColumn('invoices', 'discount', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0.00,
      }, { transaction });

      await queryInterface.addColumn('invoices', 'taxable_amount', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0.00,
      }, { transaction });

      await queryInterface.addColumn('invoices', 'cgst', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0.00,
      }, { transaction });

      await queryInterface.addColumn('invoices', 'sgst', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0.00,
      }, { transaction });

      await queryInterface.addColumn('invoices', 'igst', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0.00,
      }, { transaction });

      await queryInterface.addColumn('invoices', 'other_charges', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0.00,
      }, { transaction });

      await queryInterface.addColumn('invoices', 'round_off', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0.00,
      }, { transaction });

      await queryInterface.addColumn('invoices', 'created_by', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      }, { transaction });

      await queryInterface.addColumn('job_cards', 'billing_status', {
        type: Sequelize.STRING(30),
        allowNull: false,
        defaultValue: 'UNBILLED',
      }, { transaction });

      await queryInterface.createTable('invoice_job_cards', {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        invoice_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: 'invoices', key: 'id' },
          onDelete: 'CASCADE',
        },
        job_card_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: 'job_cards', key: 'id' },
          onDelete: 'RESTRICT',
        },
        subtotal: {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
        },
        discount: {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
        },
        taxable_amount: {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
        },
        tax_amount: {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
        },
        total_amount: {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
        },
        created_at: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        updated_at: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      }, { transaction });

      await queryInterface.addIndex('invoice_job_cards', ['invoice_id', 'job_card_id'], {
        unique: true,
        name: 'invoice_job_cards_invoice_job_unique',
        transaction,
      });

      await queryInterface.addIndex('invoice_job_cards', ['job_card_id'], {
        name: 'invoice_job_cards_job_card_id_idx',
        transaction,
      });

      await queryInterface.createTable('invoice_items', {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        invoice_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: 'invoices', key: 'id' },
          onDelete: 'CASCADE',
        },
        job_card_id: {
          type: Sequelize.INTEGER,
          allowNull: true,
          references: { model: 'job_cards', key: 'id' },
          onDelete: 'SET NULL',
        },
        product_id: {
          type: Sequelize.INTEGER,
          allowNull: true,
        },
        item_name: {
          type: Sequelize.STRING(150),
          allowNull: false,
        },
        description: {
          type: Sequelize.TEXT,
          allowNull: true,
        },
        quantity: {
          type: Sequelize.DECIMAL(12, 3),
          allowNull: false,
          defaultValue: 1,
        },
        unit: {
          type: Sequelize.STRING(30),
          allowNull: true,
          defaultValue: 'Nos',
        },
        rate: {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
        },
        discount: {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
        },
        tax_rate: {
          type: Sequelize.DECIMAL(5, 2),
          allowNull: false,
          defaultValue: 18.00,
        },
        tax_amount: {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
        },
        amount: {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
        },
        created_at: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        updated_at: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      }, { transaction });

      await queryInterface.addIndex('invoice_items', ['invoice_id'], {
        name: 'invoice_items_invoice_id_idx',
        transaction,
      });

      await queryInterface.addIndex('invoice_items', ['job_card_id'], {
        name: 'invoice_items_job_card_id_idx',
        transaction,
      });

      await queryInterface.addIndex('job_cards', ['billing_status'], {
        name: 'job_cards_billing_status_idx',
        transaction,
      });

      await queryInterface.addIndex('job_cards', ['customer_id', 'status', 'billing_status'], {
        name: 'job_cards_customer_billing_idx',
        transaction,
      });

      await queryInterface.sequelize.query(
        `
          UPDATE invoices
          SET
            invoice_date = created_at::date,
            due_date = (created_at::date + INTERVAL '30 days'),
            taxable_amount = COALESCE(subtotal, 0),
            cgst = CASE
              WHEN COALESCE(tax_amount, 0) > 0 THEN ROUND((tax_amount / 2)::numeric, 2)
              ELSE 0
            END,
            sgst = CASE
              WHEN COALESCE(tax_amount, 0) > 0 THEN ROUND((tax_amount / 2)::numeric, 2)
              ELSE 0
            END
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `
          UPDATE job_cards
          SET billing_status = 'FULLY_INVOICED'
          WHERE tax_invoice_id IS NOT NULL
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `
          INSERT INTO invoice_job_cards (
            invoice_id, job_card_id, subtotal, discount, taxable_amount,
            tax_amount, total_amount, created_at, updated_at
          )
          SELECT DISTINCT ON (i.job_card_id)
            i.id,
            i.job_card_id,
            COALESCE(i.subtotal, 0),
            0,
            COALESCE(i.taxable_amount, i.subtotal, 0),
            COALESCE(i.tax_amount, 0),
            COALESCE(i.total_amount, 0),
            i.created_at,
            i.updated_at
          FROM invoices i
          WHERE i.job_card_id IS NOT NULL
            AND i.invoice_type IN ('Tax Invoice', 'Proforma Invoice')
          ORDER BY i.job_card_id, i.created_at DESC
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `
          INSERT INTO invoice_items (
            invoice_id, job_card_id, item_name, description, quantity, unit,
            rate, discount, tax_rate, tax_amount, amount, created_at, updated_at
          )
          SELECT
            i.id,
            i.job_card_id,
            'Job Charges',
            CONCAT(
              'Laser Cutting - ',
              COALESCE(jc.material_name, 'Material'),
              ' ',
              COALESCE(jc.thickness_mm::text, ''),
              'mm'
            ),
            1,
            'Nos',
            COALESCE(i.subtotal, 0),
            0,
            COALESCE(i.tax_rate_pct, 18),
            COALESCE(i.tax_amount, 0),
            COALESCE(i.subtotal, 0),
            i.created_at,
            i.updated_at
          FROM invoices i
          LEFT JOIN job_cards jc ON jc.id = i.job_card_id
          WHERE i.job_card_id IS NOT NULL
            AND i.invoice_type IN ('Tax Invoice', 'Proforma Invoice')
            AND NOT EXISTS (
              SELECT 1 FROM invoice_items ii WHERE ii.invoice_id = i.id
            )
        `,
        { transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.dropTable('invoice_items', { transaction });
      await queryInterface.dropTable('invoice_job_cards', { transaction });
      await queryInterface.removeIndex('job_cards', 'job_cards_customer_billing_idx', { transaction }).catch(() => {});
      await queryInterface.removeIndex('job_cards', 'job_cards_billing_status_idx', { transaction }).catch(() => {});
      await queryInterface.removeColumn('job_cards', 'billing_status', { transaction });
      await queryInterface.removeColumn('invoices', 'created_by', { transaction });
      await queryInterface.removeColumn('invoices', 'round_off', { transaction });
      await queryInterface.removeColumn('invoices', 'other_charges', { transaction });
      await queryInterface.removeColumn('invoices', 'igst', { transaction });
      await queryInterface.removeColumn('invoices', 'sgst', { transaction });
      await queryInterface.removeColumn('invoices', 'cgst', { transaction });
      await queryInterface.removeColumn('invoices', 'taxable_amount', { transaction });
      await queryInterface.removeColumn('invoices', 'discount', { transaction });
      await queryInterface.removeColumn('invoices', 'due_date', { transaction });
      await queryInterface.removeColumn('invoices', 'invoice_date', { transaction });
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
