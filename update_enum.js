const { sequelize } = require('./src/models');
async function run() {
  await sequelize.query(`ALTER TYPE enum_email_logs_email_type ADD VALUE 'ProductionComplete'`);
  console.log('Enum updated');
}
run().catch(console.error).finally(() => process.exit(0));
