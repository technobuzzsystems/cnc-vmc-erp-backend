const app = require('./app');
const { ensureDatabaseExists } = require('./config/database');
const models = require('./models');
const { startEmailScheduler } = require('./jobs/emailScheduler');
const emailConfig = require('./config/email.config');
const whatsappConfig = require('./config/whatsapp.config');
const storageConfig = require('./config/storage.config');

const PORT = process.env.PORT || 3000;

async function bootstrap() {
  try {
    await ensureDatabaseExists();

    try {
      const roleCount = await models.Role.count();
      const adminExists = await models.User.findOne({ where: { username: 'admin' } });
      if (roleCount === 0 || !adminExists) {
        console.warn(
          '\x1b[33m%s\x1b[0m',
          'No default admin found. Run "npm run db:seed" to create roles, permissions, and default admin.'
        );
      }
    } catch (dbErr) {
      console.warn(
        '\x1b[33m%s\x1b[0m',
        'Database tables are not initialized. Run "npm run db:migrate" then "npm run db:seed".'
      );
    }

    if (emailConfig.isConfigured()) {
      startEmailScheduler();
    } else {
      console.warn(
        '\x1b[33m%s\x1b[0m',
        'SMTP is not configured. Set SMTP_* variables in .env to enable email notifications.'
      );
    }
  } catch (error) {
    console.error('Error during bootstrapping:', error.message);
  }
}

app.listen(PORT, async () => {
  const { sequelize } = require('./config/database');
  console.log(`CNC & VMC ERP Server running on port ${PORT}`);
  console.log(`Database: ${sequelize.config.database} @ ${sequelize.config.host}`);
  console.log(`Storage: ${storageConfig.isS3Enabled() ? 's3' : 'local'}`);
  console.log(`Email configured: ${emailConfig.isConfigured() ? 'yes' : 'no'}`);
  console.log(`WhatsApp configured: ${whatsappConfig.isConfigured() ? 'yes' : 'no'}`);
  await bootstrap();
});
