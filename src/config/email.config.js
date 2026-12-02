/**
 * Hostinger SMTP configuration (credentials from environment only).
 */
function parseBool(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

const port = parseInt(process.env.SMTP_PORT || '465', 10);

module.exports = {
  host: process.env.SMTP_HOST || 'smtp.hostinger.com',
  port: Number.isNaN(port) ? 465 : port,
  secure: parseBool(process.env.SMTP_SECURE, true),
  user: process.env.SMTP_USER || '',
  password: process.env.SMTP_PASSWORD || '',
  from: process.env.SMTP_FROM || 'Laser ERP <demo@lasererp.com>',
  maxRetries: parseInt(process.env.SMTP_MAX_RETRIES || '3', 10),
  retryDelayMs: parseInt(process.env.SMTP_RETRY_DELAY_MS || '2000', 10),
  cronSchedule: process.env.EMAIL_REMINDER_CRON || '0 9 * * *',
  isConfigured() {
    return Boolean(this.host && this.user && this.password);
  },
};
