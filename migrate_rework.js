require('dotenv').config();
const { sequelize } = require('./src/config/database');

async function migrate() {
  try {
    console.log('Adding fields to JobCard...');
    const fields = [
      'rework_count', 'scrap_used_qty', 'fresh_used_for_rework_qty', 'short_closed_qty'
    ];
    for (const field of fields) {
      try {
        await sequelize.query(`ALTER TABLE job_cards ADD COLUMN "${field}" INTEGER NOT NULL DEFAULT 0;`);
        console.log(`Added column ${field}`);
      } catch (e) {
        if (e.message.includes('already exists') || e.message.includes('duplicate column')) {
          console.log(`Column ${field} already exists`);
        } else {
          console.log(`Error adding ${field}:`, e.message);
        }
      }
    }
    
    // Create ScrapInventory table if not exists using raw SQL
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS scrap_inventories (
        id SERIAL PRIMARY KEY,
        material_id INTEGER NOT NULL,
        thickness DECIMAL(10, 4) NOT NULL,
        thickness_unit VARCHAR(10) NOT NULL DEFAULT 'mm',
        thickness_mm DECIMAL(6, 2) NOT NULL,
        quantity_on_hand INTEGER NOT NULL DEFAULT 0,
        remarks VARCHAR(500),
        created_by INTEGER,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL
      );
    `);

    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS scrap_inventory_ledgers (
        id SERIAL PRIMARY KEY,
        scrap_inventory_id INTEGER NOT NULL,
        transaction_type VARCHAR(10) NOT NULL,
        quantity INTEGER NOT NULL,
        reference_type VARCHAR(50),
        reference_id INTEGER,
        remarks VARCHAR(500),
        created_by INTEGER,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL
      );
    `);

    console.log('Migration complete.');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

migrate();
