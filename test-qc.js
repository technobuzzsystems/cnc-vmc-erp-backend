const { QCInspection, JobCard, User } = require('./src/models');
const qcInspectionService = require('./src/services/qc-inspection.service');

async function run() {
  try {
    const list = await qcInspectionService.listByJobCard(8);
    console.log(JSON.stringify(list, null, 2));
  } catch (error) {
    console.error('Error:', error.message);
    console.error(error.stack);
  }
}

run();
