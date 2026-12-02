const { ProductionReport, JobCard, Customer } = require('../models');
const { sequelize } = require('../config/database');
const { generateFlatCode } = require('../utils/codeHelpers');

exports.create = async (req, res) => {
  try {
    const {
      job_card_id,
      build_time,
      trade_name,
      job_num,
      client_name,
      plate_num,
      material_name,
      thickness,
      sheet_size,
      cutting_size,
      num_of_sheets,
      utilization_rate,
      scrap_rate,
      waste_weight_kg,
      cut_length_m,
      cutting_time_seconds,
      punch_num,
      punch_time_seconds,
      total_time_seconds,
      sheet_price,
      cutting_price,
      working_price,
      punch_price,
      total_price,
      nesting_layout_data,
    } = req.body;

    const jobCardId = parseInt(job_card_id, 10);
    if (Number.isNaN(jobCardId)) {
      return res.status(400).json({ error: 'A valid job_card_id is required' });
    }

    const jobCard = await JobCard.findByPk(jobCardId);
    if (!jobCard) {
      return res.status(404).json({ error: 'Job Card not found' });
    }

    const existingReport = await ProductionReport.findOne({ where: { job_card_id: jobCardId } });
    if (existingReport) {
      return res.status(400).json({ error: 'Production report already exists for this job card' });
    }

    const report = await sequelize.transaction(async (transaction) => {
      const createdReport = await ProductionReport.create({
        report_code: await generateFlatCode(ProductionReport, 'report_code', 'PRD'),
        job_card_id: jobCardId,
        build_time: build_time || new Date(),
        trade_name,
        job_num,
        client_name,
        plate_num,
        material_name,
        thickness,
        sheet_size,
        cutting_size,
        num_of_sheets,
        utilization_rate,
        scrap_rate,
        waste_weight_kg,
        cut_length_m,
        cutting_time_seconds,
        punch_num,
        punch_time_seconds,
        total_time_seconds,
        sheet_price,
        cutting_price,
        working_price,
        punch_price,
        total_price,
        nesting_layout_data: typeof nesting_layout_data === 'object'
          ? JSON.stringify(nesting_layout_data)
          : nesting_layout_data,
      }, { transaction });

      let nextStatus = 'QC';
      if (jobCard.bending_required) {
        nextStatus = 'Bending';
      }
      await jobCard.update({ status: nextStatus }, { transaction });

      return createdReport;
    });

    res.status(201).json(report);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getByJobCardId = async (req, res) => {
  try {
    const jobCardId = parseInt(req.params.jobCardId, 10);
    if (Number.isNaN(jobCardId)) {
      return res.status(400).json({ error: 'A valid job card ID is required' });
    }

    const report = await ProductionReport.findOne({
      where: { job_card_id: jobCardId },
      include: [{
        model: JobCard,
        as: 'jobCard',
        include: [{ model: Customer, as: 'customer' }]
      }]
    });

    if (!report) {
      return res.status(404).json({ error: 'Production Report not found for this Job Card' });
    }
    res.json(report);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getAnalyticsSummary = async (req, res) => {
  try {
    const [totalReports, aggregates, recentReports] = await Promise.all([
      ProductionReport.count(),
      ProductionReport.findOne({
        attributes: [
          [sequelize.fn('SUM', sequelize.col('cut_length_m')), 'totalLength'],
          [sequelize.fn('SUM', sequelize.col('total_time_seconds')), 'totalTime'],
          [sequelize.fn('AVG', sequelize.col('utilization_rate')), 'avgUtil'],
        ],
        raw: true,
      }),
      ProductionReport.findAll({
        attributes: ['id', 'report_code', 'job_card_id', 'job_num', 'cut_length_m', 'utilization_rate', 'created_at'],
        limit: 10,
        order: [['created_at', 'DESC']],
      }),
    ]);

    const totalLength = parseFloat(aggregates?.totalLength || 0);
    const totalTime = parseInt(aggregates?.totalTime || 0, 10);
    const averageUtilization = parseFloat(aggregates?.avgUtil || 0);

    res.json({
      totalReports,
      totalLengthMeters: totalLength,
      totalTimeHours: totalTime / 3600,
      averageUtilizationPct: averageUtilization,
      recentReports,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
