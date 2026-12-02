/**
 * DealSMS WhatsApp configuration (credentials from environment only).
 * Mirrors the company-approved provider used in 1Book / TechnoBackend.
 */
function parseBool(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

module.exports = {
  enabled: parseBool(process.env.WHATSAPP_ENABLED, false),
  testMode: parseBool(process.env.WHATSAPP_TEST_MODE, true),
  logSends: parseBool(process.env.LOG_WHATSAPP_SENDS, true),
  apiUrl: process.env.DEALSMS_API_URL || 'https://dealsms.in/api/send',
  instanceId: process.env.DEALSMS_INSTANCE_ID || '',
  accessToken: process.env.DEALSMS_ACCESS_TOKEN || '',
  messages: {
    cutting: process.env.WHATSAPP_MSG_CUTTING
      || 'Hello {{customer_name}}, your Job Card {{job_number}} has successfully completed the Cutting operation.',
    production: process.env.WHATSAPP_MSG_PRODUCTION
      || 'Hello {{customer_name}}, your Job Card {{job_number}} has successfully completed the Cutting and Bending operations.',
    dispatch: process.env.WHATSAPP_MSG_DISPATCH
      || 'Hello {{customer_name}}, your Job Card {{job_number}} has been dispatched.',
  },
  isConfigured() {
    return Boolean(this.enabled && this.apiUrl && this.instanceId && this.accessToken);
  },
};
