/**
 * Configurable business rules for production monitoring alerts.
 * Override via environment variables in deployment.
 */
module.exports = {
  /** Minutes after operator assignment before a "not started" alert appears */
  JOB_NOT_STARTED_GRACE_MINUTES: parseInt(process.env.JOB_NOT_STARTED_GRACE_MINUTES || '30', 10),
  /** Minutes waiting before alert severity escalates to orange */
  JOB_ALERT_ORANGE_MINUTES: parseInt(process.env.JOB_ALERT_ORANGE_MINUTES || '120', 10),
  /** Minutes waiting before alert severity escalates to red */
  JOB_ALERT_RED_MINUTES: parseInt(process.env.JOB_ALERT_RED_MINUTES || '480', 10),
};
