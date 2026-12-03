const emailSettingsService = require('../services/emailSettings.service');
const emailHistoryService = require('../services/emailHistory.service');
const emailNotificationService = require('../services/emailNotification.service');
const { verifySmtpConnection } = require('../services/email.service');

exports.getSettings = async (req, res) => {
  try {
    const settings = await emailSettingsService.getSettings({ forceRefresh: true });
    res.json(settings);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const settings = await emailSettingsService.updateSettings(req.body, req.user?.id || null);
    res.json(settings);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.listHistory = async (req, res) => {
  try {
    const result = await emailHistoryService.listEmailLogs(req.query);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getHistoryById = async (req, res) => {
  try {
    const email = await emailHistoryService.getEmailLogById(req.params.id);
    if (!email) return res.status(404).json({ error: 'Email log not found' });
    res.json(email);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.resend = async (req, res) => {
  try {
    const result = await emailHistoryService.resendEmail(req.params.id);
    if (!result) return res.status(404).json({ error: 'Email log not found' });
    if (!result.success) return res.status(502).json({ error: result.error || 'Failed to resend email', email: result.email });
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.verifySmtp = async (req, res) => {
  try {
    const result = await verifySmtpConnection();
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
};

exports.runReminders = async (req, res) => {
  try {
    const result = await emailNotificationService.processPaymentReminders();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.sendManualReminder = async (req, res) => {
  try {
    const { invoice_number, route_card_no, customer_id } = req.body || {};
    if (!invoice_number && !route_card_no && !customer_id) {
      return res.status(400).json({ error: 'Provide customer_id, invoice_number, or route_card_no' });
    }

    const result = await emailNotificationService.sendManualPaymentReminder({
      invoiceNumber: invoice_number,
      routeCardNo: route_card_no,
      customerId: customer_id,
    });

    if (result.skipped && !result.success) {
      return res.status(400).json({ error: result.reason || 'Reminder was not sent', ...result });
    }
    if (!result.success) {
      return res.status(502).json({ error: result.error || 'Failed to send reminder', ...result });
    }
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.sendDispatchTest = async (req, res) => {
  try {
    const routeCardId = parseInt(req.params.routeCardId, 10);
    if (Number.isNaN(routeCardId)) return res.status(400).json({ error: 'Invalid route card id' });
    const result = await emailNotificationService.sendDispatchConfirmation(routeCardId);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
