const asyncHandler = require('express-async-handler');
const { Op } = require('sequelize');
const { JobCard, Customer, Inquiry } = require('../models');

exports.globalSearch = asyncHandler(async (req, res) => {
  const { q } = req.query;
  if (!q || q.trim().length < 2) {
    return res.json({ results: [] });
  }

  const term = `%${q.trim()}%`;
  const limit = 5; // Max 5 results per category

  const [jobCards, customers, inquiries] = await Promise.all([
    JobCard.findAll({
      where: {
        [Op.or]: [
          { job_number: { [Op.iLike]: term } },
          { material_name: { [Op.iLike]: term } },
          { '$customer.company_name$': { [Op.iLike]: term } },
          { '$customer.name$': { [Op.iLike]: term } }
        ]
      },
      include: [{ model: Customer, as: 'customer', attributes: ['company_name', 'name'] }],
      limit,
      order: [['created_at', 'DESC']]
    }),
    Customer.findAll({
      where: {
        [Op.or]: [
          { company_name: { [Op.iLike]: term } },
          { name: { [Op.iLike]: term } },
          { mobile: { [Op.iLike]: term } },
          { email: { [Op.iLike]: term } }
        ]
      },
      limit,
      order: [['created_at', 'DESC']]
    }),
    Inquiry.findAll({
      where: {
        [Op.or]: [
          { inquiry_code: { [Op.iLike]: term } },
          { company_name: { [Op.iLike]: term } },
          { customer_name: { [Op.iLike]: term } },
          { '$customer.company_name$': { [Op.iLike]: term } },
          { '$customer.name$': { [Op.iLike]: term } }
        ]
      },
      include: [{ model: Customer, as: 'customer', attributes: ['company_name', 'name'] }],
      limit,
      order: [['created_at', 'DESC']]
    })
  ]);

  const results = [];

  jobCards.forEach(jc => {
    results.push({
      id: jc.id,
      type: 'JobCard',
      title: jc.job_number,
      subtitle: `${jc.customer?.company_name || jc.customer?.name || 'Unknown'} - ${jc.material_name}`,
      status: jc.status,
      route: `/job-cards/${jc.id}`
    });
  });

  customers.forEach(c => {
    results.push({
      id: c.id,
      type: 'Customer',
      title: c.company_name || c.name,
      subtitle: c.mobile,
      status: null,
      route: `/customers/${c.id}`
    });
  });

  inquiries.forEach(i => {
    results.push({
      id: i.id,
      type: 'Inquiry',
      title: `Inquiry #${i.id}`,
      subtitle: i.customer?.company_name || i.customer?.name || 'Unknown',
      status: i.status,
      route: `/inquiries` // Usually inquiries don't have detail pages, maybe a modal
    });
  });

  res.json({ results });
});
