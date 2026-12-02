const { notifyProductionCompleteAsync } = require('./src/services/emailNotification.service');

async function run() {
  console.log("Running notifyProductionCompleteAsync for job card 28...");
  notifyProductionCompleteAsync(28);
}
run().catch(console.error);
