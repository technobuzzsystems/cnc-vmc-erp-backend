/**
 * Low-level DealSMS WhatsApp sender (company-approved provider).
 * Same contract as 1Book TechnoBackend whatsappSender.js.
 * Never throws to callers — returns { ok, status, body, error }.
 */
const whatsappConfig = require('../config/whatsapp.config');

async function callProvider(payload) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    const resp = await fetch(whatsappConfig.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const text = await resp.text().catch(() => '');
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = { raw: text };
    }

    // DealSMS often returns HTTP 200 with { status: "error", message: "..." }.
    const providerFailed = body
      && typeof body === 'object'
      && !Array.isArray(body)
      && String(body.status || '').toLowerCase() === 'error';

    const ok = resp.ok && !providerFailed;
    console.log('[WhatsApp] provider response:', { status: resp.status, ok, body });
    return {
      ok,
      status: resp.status,
      body,
      error: providerFailed ? (body.message || 'DealSMS provider error') : null,
    };
  } catch (err) {
    console.error('[WhatsApp] network/error:', err.message || err);
    return { ok: false, error: err.message || String(err) };
  }
}

/**
 * @param {string} number E.164-style digits, e.g. 91XXXXXXXXXX
 * @param {string} message Plain text message
 */
async function sendTextMessage(number, message) {
  if (whatsappConfig.testMode) {
    console.log('[WhatsApp TEST MODE] Would send to:', number, 'msg:', message);
    return { ok: true, status: 200, body: { test_mode: true }, testMode: true };
  }

  const payload = {
    number: String(number),
    type: 'text',
    message: message || '',
    instance_id: whatsappConfig.instanceId,
    access_token: whatsappConfig.accessToken,
  };

  console.log('[WhatsApp] POST text payload:', { number, messageLength: (message || '').length });
  return callProvider(payload);
}

module.exports = {
  sendTextMessage,
};
