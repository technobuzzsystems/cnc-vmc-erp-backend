const { EmailSetting } = require('../models');

const CACHE_TTL_MS = 30_000;
let cachedSettings = null;
let cachedAt = 0;

function normalizeReminderDays(value) {
  const source = Array.isArray(value) ? value : EmailSetting.DEFAULT_REMINDER_DAYS;
  const days = source
    .map((d) => parseInt(d, 10))
    .filter((d) => !Number.isNaN(d) && d > 0)
    .sort((a, b) => a - b);
  return [...new Set(days.length ? days : EmailSetting.DEFAULT_REMINDER_DAYS)];
}

function normalizeOverdueBlockDays(value) {
  const parsed = parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed < 1) {
    return EmailSetting.DEFAULT_OVERDUE_BLOCK_DAYS || 30;
  }
  return Math.min(3650, parsed);
}

function formatSettings(row) {
  const plain = row.get ? row.get({ plain: true }) : row;
  return {
    id: plain.id,
    reminders_enabled: Boolean(plain.reminders_enabled),
    reminder_days: normalizeReminderDays(plain.reminder_days),
    overdue_block_enabled: plain.overdue_block_enabled !== false,
    overdue_block_days: normalizeOverdueBlockDays(plain.overdue_block_days),
    dispatch_subject: plain.dispatch_subject,
    reminder_subject: plain.reminder_subject,
    company_logo_url: plain.company_logo_url,
    company_signature: plain.company_signature,
    bank_details: plain.bank_details,
    contact_phone: plain.contact_phone,
    contact_email: plain.contact_email,
    contact_address: plain.contact_address,
    contact_website: plain.contact_website,
    dispatch_template: plain.dispatch_template,
    reminder_template: plain.reminder_template,
    updated_by: plain.updated_by,
    updated_at: plain.updated_at,
    created_at: plain.created_at,
  };
}

async function ensureDefaultSettings() {
  let settings = await EmailSetting.findOne({ order: [['id', 'ASC']] });
  if (!settings) {
    settings = await EmailSetting.create({});
  }
  return settings;
}

async function getSettings({ forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && cachedSettings && (now - cachedAt) < CACHE_TTL_MS) {
    return cachedSettings;
  }

  const row = await ensureDefaultSettings();
  cachedSettings = formatSettings(row);
  cachedAt = now;
  return cachedSettings;
}

async function updateSettings(payload, userId = null) {
  const row = await ensureDefaultSettings();
  const updates = {};

  if (payload.reminders_enabled !== undefined) {
    updates.reminders_enabled = Boolean(payload.reminders_enabled);
  }
  if (payload.reminder_days !== undefined) {
    updates.reminder_days = normalizeReminderDays(payload.reminder_days);
  }
  if (payload.overdue_block_enabled !== undefined) {
    updates.overdue_block_enabled = Boolean(payload.overdue_block_enabled);
  }
  if (payload.overdue_block_days !== undefined) {
    updates.overdue_block_days = normalizeOverdueBlockDays(payload.overdue_block_days);
  }
  if (payload.dispatch_subject !== undefined) {
    updates.dispatch_subject = String(payload.dispatch_subject || '').trim()
      || 'Your Order Has Been Dispatched | Laser ERP';
  }
  if (payload.reminder_subject !== undefined) {
    updates.reminder_subject = String(payload.reminder_subject || '').trim()
      || 'Payment Reminder | Invoice {{invoice_number}}';
  }
  if (payload.company_logo_url !== undefined) {
    updates.company_logo_url = payload.company_logo_url || null;
  }
  if (payload.company_signature !== undefined) {
    updates.company_signature = payload.company_signature || null;
  }
  if (payload.bank_details !== undefined) {
    updates.bank_details = payload.bank_details || null;
  }
  if (payload.contact_phone !== undefined) {
    updates.contact_phone = payload.contact_phone || null;
  }
  if (payload.contact_email !== undefined) {
    updates.contact_email = payload.contact_email || null;
  }
  if (payload.contact_address !== undefined) {
    updates.contact_address = payload.contact_address || null;
  }
  if (payload.contact_website !== undefined) {
    updates.contact_website = payload.contact_website || null;
  }
  if (payload.dispatch_template !== undefined) {
    updates.dispatch_template = payload.dispatch_template || null;
  }
  if (payload.reminder_template !== undefined) {
    updates.reminder_template = payload.reminder_template || null;
  }

  updates.updated_by = userId || null;
  await row.update(updates);

  cachedSettings = null;
  cachedAt = 0;
  return getSettings({ forceRefresh: true });
}

function getBrandingFromSettings(settings) {
  return {
    logoUrl: settings.company_logo_url || null,
    logoCid: !settings.company_logo_url,
    companySignature: settings.company_signature,
    bankDetails: settings.bank_details,
    contactPhone: settings.contact_phone,
    contactEmail: settings.contact_email || 'demo@lasererp.com',
    contactAddress: settings.contact_address,
    contactWebsite: settings.contact_website || 'www.lasererp.com',
  };
}

module.exports = {
  getSettings,
  updateSettings,
  getBrandingFromSettings,
  normalizeReminderDays,
  normalizeOverdueBlockDays,
  ensureDefaultSettings,
};
