const { sequelize } = require('./src/config/database');

async function migrate() {
  try {
    await sequelize.query('ALTER TABLE purchase_order_items ADD COLUMN quantity_accepted DECIMAL(14,3) NOT NULL DEFAULT 0;');
    await sequelize.query('ALTER TABLE purchase_order_items ADD COLUMN quantity_rejected DECIMAL(14,3) NOT NULL DEFAULT 0;');
    await sequelize.query('ALTER TABLE purchase_order_items ADD COLUMN quantity_returned DECIMAL(14,3) NOT NULL DEFAULT 0;');
    
    await sequelize.query('ALTER TABLE purchase_order_receipt_logs ADD COLUMN quantity_accepted DECIMAL(14,3) NOT NULL DEFAULT 0;');
    await sequelize.query('ALTER TABLE purchase_order_receipt_logs ADD COLUMN quantity_rejected DECIMAL(14,3) NOT NULL DEFAULT 0;');
    await sequelize.query('ALTER TABLE purchase_order_receipt_logs ADD COLUMN quantity_returned DECIMAL(14,3) NOT NULL DEFAULT 0;');
    await sequelize.query('ALTER TABLE purchase_order_receipt_logs ADD COLUMN rejection_reason TEXT NULL;');
    await sequelize.query('ALTER TABLE purchase_order_receipt_logs ADD COLUMN return_reason TEXT NULL;');
    
    console.log('Migration successful');
  } catch (err) {
    console.error('Migration failed:', err.message);
  } finally {
    process.exit(0);
  }
}
migrate();
