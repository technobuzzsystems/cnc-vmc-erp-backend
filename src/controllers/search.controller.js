const asyncHandler = require('express-async-handler');
const { Op } = require('sequelize');
const { RouteCard, Customer, Inquiry, RawMaterialStock } = require('../models');

exports.globalSearch = asyncHandler(async (req, res) => {
  const { q } = req.query;
  if (!q || q.trim().length < 2) {
    return res.json({ results: [] });
  }

  const term = `%${q.trim()}%`;
  const limit = 5;

  const [routeCards, customers, inquiries, rmStocks] = await Promise.all([
    RouteCard.findAll({
      where: {
        [Op.or]: [
          { route_card_no: { [Op.iLike]: term } },
          { part_name: { [Op.iLike]: term } },
          { part_number: { [Op.iLike]: term } },
          { customer_po_no: { [Op.iLike]: term } },
          { rm_heat_number: { [Op.iLike]: term } },
          { customer_name: { [Op.iLike]: term } },
        ],
      },
      include: [{ model: Customer, as: 'customer', attributes: ['company_name', 'name'], required: false }],
      limit,
      order: [['created_at', 'DESC']],
    }),
    Customer.findAll({
      where: {
        [Op.or]: [
          { company_name: { [Op.iLike]: term } },
          { name: { [Op.iLike]: term } },
          { mobile: { [Op.iLike]: term } },
          { email: { [Op.iLike]: term } },
        ],
      },
      limit,
      order: [['created_at', 'DESC']],
    }),
    Inquiry.findAll({
      where: {
        [Op.or]: [
          { inquiry_code: { [Op.iLike]: term } },
          { part_name: { [Op.iLike]: term } },
          { company_name: { [Op.iLike]: term } },
          { customer_name: { [Op.iLike]: term } },
        ],
      },
      include: [{ model: Customer, as: 'customer', attributes: ['company_name', 'name'], required: false }],
      limit,
      order: [['created_at', 'DESC']],
    }),
    RawMaterialStock.findAll({
      where: {
        [Op.or]: [
          { material_name: { [Op.iLike]: term } },
          { grade: { [Op.iLike]: term } },
          { heat_number: { [Op.iLike]: term } },
        ],
      },
      limit,
      order: [['created_at', 'DESC']],
    }),
  ]);

  const results = [];

  routeCards.forEach((rc) => {
    results.push({
      id: rc.id,
      type: 'RouteCard',
      title: rc.route_card_no,
      subtitle: `${rc.customer?.company_name || rc.customer_name || 'Customer'} — ${rc.part_name} (${rc.current_stage})`,
      status: rc.status,
      route: `/route-cards/${rc.id}`,
    });
  });

  customers.forEach((c) => {
    results.push({
      id: c.id,
      type: 'Customer',
      title: c.company_name || c.name,
      subtitle: c.mobile,
      status: null,
      route: `/customers/${c.id}`,
    });
  });

  inquiries.forEach((i) => {
    results.push({
      id: i.id,
      type: 'Quotation',
      title: i.inquiry_code,
      subtitle: `${i.customer?.company_name || i.company_name || 'Lead'} — ${i.part_name || 'Inquiry'}`,
      status: i.status,
      route: `/inquiries`,
    });
  });

  rmStocks.forEach((s) => {
    results.push({
      id: s.id,
      type: 'RawMaterial',
      title: `${s.grade} (${s.heat_number})`,
      subtitle: `${s.material_name} — ${s.quantity_available} ${s.unit}`,
      status: s.status,
      route: `/rm-inventory`,
    });
  });

  res.json({ results });
});
