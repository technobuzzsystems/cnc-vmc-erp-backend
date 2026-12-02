'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.addIndex('inquiries', ['customer_id'], {
      name: 'inquiries_customer_id_idx',
    });

    await queryInterface.addIndex('inquiries', ['status', 'created_at'], {
      name: 'inquiries_status_created_at_idx',
    });

    await queryInterface.addIndex('inquiries', ['source'], {
      name: 'inquiries_source_idx',
    });

    await queryInterface.addIndex('drawings', ['inquiry_id'], {
      name: 'drawings_inquiry_id_idx',
    });

    await queryInterface.addIndex('drawings', ['inquiry_id', 'version'], {
      name: 'drawings_inquiry_id_version_idx',
    });

    // Supports customer name/company search used by inquiry list filters
    await queryInterface.addIndex('customers', ['company_name'], {
      name: 'customers_company_name_idx',
    });

    await queryInterface.addIndex('customers', ['name'], {
      name: 'customers_name_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('customers', 'customers_name_idx');
    await queryInterface.removeIndex('customers', 'customers_company_name_idx');
    await queryInterface.removeIndex('drawings', 'drawings_inquiry_id_version_idx');
    await queryInterface.removeIndex('drawings', 'drawings_inquiry_id_idx');
    await queryInterface.removeIndex('inquiries', 'inquiries_source_idx');
    await queryInterface.removeIndex('inquiries', 'inquiries_status_created_at_idx');
    await queryInterface.removeIndex('inquiries', 'inquiries_customer_id_idx');
  },
};
