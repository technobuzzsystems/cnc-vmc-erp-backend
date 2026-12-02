const { EmailLog, JobCard, Customer } = require('./src/models');
const { Op } = require('sequelize');

async function run() {
  const jobCard = await JobCard.findByPk(27);
  if (!jobCard) {
    console.log("Job card not found by ID 27");
    const test = await JobCard.findOne({ order: [['id', 'DESC']]});
    console.log("Last job card is:", test.id, test.job_number);
    return;
  }
  const logs = await EmailLog.findAll({ where: { job_card_id: jobCard.id } });
  console.log("Email logs for job_card_id", jobCard.id, ":");
  console.log(JSON.stringify(logs, null, 2));

  const customer = await Customer.findByPk(jobCard.customer_id);
  console.log("Customer email:", customer.email);
}
run().catch(console.error).finally(() => process.exit(0));
