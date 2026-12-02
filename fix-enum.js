const { sequelize } = require('./src/config/database');

(async () => {
  try {
    await sequelize.query(`ALTER TYPE enum_users_role ADD VALUE IF NOT EXISTS 'PO Manager';`);
    console.log("Successfully added PO Manager to enum_users_role");
  } catch (err) {
    console.error("Error adding PO Manager to enum:", err.message);
  }
  process.exit();
})();
