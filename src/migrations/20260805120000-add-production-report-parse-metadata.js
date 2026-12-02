/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('production_reports', 'parsing_method', {
      type: Sequelize.STRING(20),
      allowNull: true,
    });
    await queryInterface.addColumn('production_reports', 'parsing_status', {
      type: Sequelize.STRING(20),
      allowNull: false,
      defaultValue: 'CONFIRMED',
    });
    await queryInterface.addColumn('production_reports', 'original_filename', {
      type: Sequelize.STRING(255),
      allowNull: true,
    });
    await queryInterface.addColumn('production_reports', 'file_mime_type', {
      type: Sequelize.STRING(100),
      allowNull: true,
    });
    await queryInterface.addColumn('production_reports', 'source_file_path', {
      type: Sequelize.STRING(500),
      allowNull: true,
    });
    await queryInterface.addColumn('production_reports', 'attachment_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'job_card_attachments', key: 'id' },
      onDelete: 'SET NULL',
    });
    await queryInterface.addColumn('production_reports', 'raw_extracted_text', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn('production_reports', 'parsed_payload', {
      type: Sequelize.JSONB,
      allowNull: true,
    });
    await queryInterface.addColumn('production_reports', 'field_confidence', {
      type: Sequelize.JSONB,
      allowNull: true,
    });
    await queryInterface.addColumn('production_reports', 'created_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'SET NULL',
    });

    await queryInterface.addIndex('production_reports', ['parsing_status'], {
      name: 'production_reports_parsing_status_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('production_reports', 'production_reports_parsing_status_idx');
    await queryInterface.removeColumn('production_reports', 'created_by');
    await queryInterface.removeColumn('production_reports', 'field_confidence');
    await queryInterface.removeColumn('production_reports', 'parsed_payload');
    await queryInterface.removeColumn('production_reports', 'raw_extracted_text');
    await queryInterface.removeColumn('production_reports', 'attachment_id');
    await queryInterface.removeColumn('production_reports', 'source_file_path');
    await queryInterface.removeColumn('production_reports', 'file_mime_type');
    await queryInterface.removeColumn('production_reports', 'original_filename');
    await queryInterface.removeColumn('production_reports', 'parsing_status');
    await queryInterface.removeColumn('production_reports', 'parsing_method');
  },
};
