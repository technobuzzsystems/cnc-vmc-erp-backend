const { JobCard, EmailLog, Customer } = require('./src/models');

async function run() {
  const latestJobCard = await JobCard.findOne({ 
    order: [['id', 'DESC']],
    include: [{ model: Customer, as: 'customer', attributes: ['email'] }]
  });
  
  console.log(`Latest Job Card: ID=${latestJobCard.id}, Number=${latestJobCard.job_number}`);
  console.log(`Status: ${latestJobCard.status}, Dispatch Status: ${latestJobCard.dispatch_status}`);
  console.log(`Customer Email: ${latestJobCard.customer.email}`);

  const logs = await EmailLog.findAll({ where: { job_card_id: latestJobCard.id } });
  console.log("Email Logs for this Job Card:");
  if (logs.length === 0) {
    console.log("No email logs found.");
  } else {
    logs.forEach(log => {
      console.log(`- Type: ${log.email_type}, Status: ${log.delivery_status}, Error: ${log.error_message}`);
    });
  }
}
run().catch(console.error).finally(() => process.exit(0));
