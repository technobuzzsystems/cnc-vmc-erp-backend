const cron = require('node-cron');
const emailConfig = require('../config/email.config');
const { processPaymentReminders } = require('../services/emailNotification.service');
const { processOverdueCustomerBlocks } = require('../services/customerBlock.service');
const { processInquiryReminders } = require('../services/inquiryEmail.service');

let scheduledTask = null;
let running = false;

async function runReminderJob() {
  if (running) {
    console.log('[EmailScheduler] Previous reminder job still running — skipping');
    return;
  }

  running = true;
  try {
    console.log('[EmailScheduler] Starting payment reminder job...');
    const result = await processPaymentReminders();
    console.log('[EmailScheduler] Reminder job finished:', result);

    console.log('[EmailScheduler] Starting overdue customer block job...');
    const blockResult = await processOverdueCustomerBlocks();
    console.log('[EmailScheduler] Customer block job finished:', blockResult);

    console.log('[EmailScheduler] Starting inquiry 7-day reminder job...');
    const inquiryResult = await processInquiryReminders();
    console.log('[EmailScheduler] Inquiry reminder job finished:', inquiryResult);
  } catch (error) {
    console.error('[EmailScheduler] Reminder/block job failed:', error.message);
  } finally {
    running = false;
  }
}

function startEmailScheduler() {
  if (scheduledTask) {
    return scheduledTask;
  }

  const schedule = emailConfig.cronSchedule || '0 9 * * *';
  if (!cron.validate(schedule)) {
    console.error(`[EmailScheduler] Invalid cron expression: ${schedule}`);
    return null;
  }

  scheduledTask = cron.schedule(schedule, () => {
    runReminderJob();
  }, {
    timezone: process.env.EMAIL_CRON_TIMEZONE || 'Asia/Kolkata',
  });

  console.log(`[EmailScheduler] Payment reminders + overdue blocks scheduled: "${schedule}" (${process.env.EMAIL_CRON_TIMEZONE || 'Asia/Kolkata'})`);
  return scheduledTask;
}

function stopEmailScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}

module.exports = {
  startEmailScheduler,
  stopEmailScheduler,
  runReminderJob,
};
