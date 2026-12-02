const { sendDispatchConfirmation } = require('./src/services/emailNotification.service');

async function run() {
  console.log("Running sendDispatchConfirmation for job card 27...");
  const result = await sendDispatchConfirmation(27);
  console.log("Result:", result);
}
run().catch(console.error).finally(() => process.exit(0));
