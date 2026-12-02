const { Inquiry, Drawing, Estimation, Customer } = require('../models');
const { Op } = require('sequelize');
const {
  validateInquiryCreate,
  validateInquirySearch,
  validateDrawingUpload,
  validateEstimationInput,
} = require('../validations/inquiry.validation');
const { generateFlatCode } = require('../utils/codeHelpers');
const { generateCustomerCode } = require('../utils/customerHelpers');
const { parsePagination, parseSortOrder } = require('../utils/queryHelpers');
const {
  generateInquiryCode,
  generateDrawingCode,
  INQUIRY_LIST_ATTRIBUTES,
  CUSTOMER_LIST_ATTRIBUTES,
  DRAWING_LIST_ATTRIBUTES,
  ESTIMATION_LIST_ATTRIBUTES,
  formatDrawingResponse,
  formatInquiryListItem,
} = require('../utils/inquiryHelpers');

const ALLOWED_SORT_FIELDS = ['created_at', 'status', 'source'];

function listIncludes() {
  return [
    {
      model: Customer,
      as: 'customer',
      attributes: CUSTOMER_LIST_ATTRIBUTES,
      required: false,
    },
    {
      model: Drawing,
      as: 'drawings',
      attributes: DRAWING_LIST_ATTRIBUTES,
      separate: true,
      order: [['version', 'DESC']],
      include: [
        {
          model: Estimation,
          as: 'estimations',
          attributes: ESTIMATION_LIST_ATTRIBUTES,
          separate: true,
          order: [['id', 'DESC']],
        },
      ],
    },
  ];
}

function buildListWhere({ search, status, source, customer_id }) {
  const where = {};

  if (status) {
    where.status = status;
  }

  if (source) {
    where.source = source;
  }

  if (customer_id) {
    where.customer_id = parseInt(customer_id, 10);
  }

  if (search) {
    const term = `%${search.trim()}%`;
    where[Op.or] = [
      { inquiry_code: { [Op.iLike]: term } },
      { notes: { [Op.iLike]: term } },
      { company_name: { [Op.iLike]: term } },
      { customer_name: { [Op.iLike]: term } },
      { mobile: { [Op.iLike]: term } },
      { '$customer.company_name$': { [Op.iLike]: term } },
      { '$customer.name$': { [Op.iLike]: term } },
      { '$customer.mobile$': { [Op.iLike]: term } },
    ];
  }

  return where;
}

async function list({
  search,
  status,
  source,
  customer_id,
  page = 1,
  limit = 10,
  sortBy = 'created_at',
  sortOrder = 'DESC',
}) {
  const queryErrors = validateInquirySearch({ search, status, source, customer_id, page, limit, sortBy, sortOrder });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit });
  const normalizedSortBy = ALLOWED_SORT_FIELDS.includes(sortBy) ? sortBy : 'created_at';
  const normalizedSortOrder = parseSortOrder(sortOrder);
  const where = buildListWhere({ search, status, source, customer_id });

  const { count, rows } = await Inquiry.findAndCountAll({
    where,
    attributes: INQUIRY_LIST_ATTRIBUTES,
    include: listIncludes(),
    limit: parsedLimit,
    offset,
    order: [[normalizedSortBy, normalizedSortOrder]],
    distinct: true,
    subQuery: false,
  });

  return {
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    inquiries: rows.map(formatInquiryListItem),
  };
}

/**
 * Promote an inquiry's lead details into the Customer table upon approval
 */
async function promoteInquiryCustomer(inquiryId, transaction = null) {
  const inquiry = await Inquiry.findByPk(inquiryId, { transaction });
  if (!inquiry) return null;

  // If already linked to an existing customer in customers table, no need to add
  if (inquiry.customer_id) {
    return inquiry.customer_id;
  }

  // Check if customer with this mobile or company name already exists in Customer table
  let customer = null;
  if (inquiry.mobile && inquiry.mobile.trim()) {
    customer = await Customer.findOne({
      where: { mobile: inquiry.mobile.trim() },
      transaction,
    });
  }
  if (!customer && inquiry.company_name && inquiry.company_name.trim()) {
    customer = await Customer.findOne({
      where: { company_name: { [Op.iLike]: inquiry.company_name.trim() } },
      transaction,
    });
  }

  if (!customer) {
    // Only when approved, create a new record in customers table
    const generatedCode = await generateCustomerCode();
    customer = await Customer.create({
      customer_code: generatedCode,
      company_name: inquiry.company_name?.trim() || inquiry.customer_name?.trim() || 'Customer',
      name: inquiry.customer_name?.trim() || inquiry.company_name?.trim() || null,
      contact_person: inquiry.customer_name?.trim() || null,
      mobile: inquiry.mobile?.trim() || '0000000000',
      email: inquiry.email?.trim() || null,
      gst_number: inquiry.gst_number?.trim() || null,
      address: inquiry.address?.trim() || null,
      outstanding_amount: 0.00,
    }, { transaction });
  }

  // Link inquiry to customer
  await inquiry.update({ customer_id: customer.id }, { transaction });
  return customer.id;
}

async function create(data) {
  const errors = validateInquiryCreate(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  let matchedCustomer = null;
  if (data.customer_id) {
    matchedCustomer = await Customer.findByPk(parseInt(data.customer_id, 10), {
      attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address', 'is_blocked', 'blocked_reason'],
    });
    if (!matchedCustomer) {
      throw new Error('Customer not found');
    }
  } else if (data.mobile && String(data.mobile).trim()) {
    // Check if customer with same mobile already exists in Customer table
    matchedCustomer = await Customer.findOne({
      where: { mobile: String(data.mobile).trim() },
      attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address', 'is_blocked', 'blocked_reason'],
    });
  } else if (data.company_name && String(data.company_name).trim()) {
    // Check if customer with same company name already exists in Customer table
    matchedCustomer = await Customer.findOne({
      where: { company_name: { [Op.iLike]: String(data.company_name).trim() } },
      attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address', 'is_blocked', 'blocked_reason'],
    });
  }

  if (matchedCustomer) {
    const { assertCustomerNotBlocked } = require('./customerBlock.service');
    assertCustomerNotBlocked(matchedCustomer);
  }

  const companyName = data.company_name?.trim() || matchedCustomer?.company_name || null;
  const customerName = data.customer_name?.trim() || matchedCustomer?.name || null;
  const mobile = data.mobile?.trim() || matchedCustomer?.mobile || null;
  const email = data.email?.trim() || matchedCustomer?.email || null;
  const gstNumber = data.gst_number?.trim() || matchedCustomer?.gst_number || null;
  const address = data.address?.trim() || matchedCustomer?.address || null;

  // Notice: We do NOT insert into Customer table here if customer is new!
  // Pending / Received inquiries store lead details on the inquiry table.
  const inquiry = await Inquiry.create({
    inquiry_code: await generateInquiryCode(Inquiry),
    customer_id: matchedCustomer ? matchedCustomer.id : null,
    company_name: companyName,
    customer_name: customerName,
    mobile: mobile,
    email: email,
    gst_number: gstNumber,
    address: address,
    source: data.source || 'Manual',
    status: 'Received',
    notes: data.notes?.trim() || null,
  });

  const createdInquiry = await Inquiry.findByPk(inquiry.id, {
    attributes: INQUIRY_LIST_ATTRIBUTES,
    include: listIncludes(),
  });

  return formatInquiryListItem(createdInquiry);
}

async function uploadDrawing({ inquiry_id, filename, file_type, version, file_path }) {
  const parsedInquiryId = inquiry_id ? parseInt(inquiry_id, 10) : null;
  const errors = validateDrawingUpload({ inquiry_id: parsedInquiryId, file_type });
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  if (!file_path) {
    throw new Error('File upload is required');
  }

  if (parsedInquiryId) {
    const inquiry = await Inquiry.findByPk(parsedInquiryId, { attributes: ['id'] });
    if (!inquiry) {
      throw new Error('Inquiry not found');
    }
  }

  const drawing = await Drawing.create({
    drawing_code: await generateDrawingCode(Drawing),
    inquiry_id: parsedInquiryId,
    filename: filename.trim(),
    file_path,
    file_type: String(file_type).toUpperCase(),
    version: parseInt(version, 10) || 1,
    is_approved: false,
  });

  return formatDrawingResponse(drawing);
}

async function approveDrawing(id, approvedBy) {
  const parsedId = parseInt(id, 10);
  if (Number.isNaN(parsedId)) {
    return null;
  }

  const drawing = await Drawing.findByPk(parsedId, {
    attributes: DRAWING_LIST_ATTRIBUTES,
  });

  if (!drawing) {
    return null;
  }

  await drawing.update({
    is_approved: true,
    approved_by: approvedBy,
  });

  if (drawing.inquiry_id) {
    // When drawing is approved, promote inquiry customer to Customer table if not already added
    await promoteInquiryCustomer(drawing.inquiry_id);

    await Inquiry.update(
      { status: 'Approved' },
      { where: { id: drawing.inquiry_id, status: { [Op.ne]: 'Rejected' } } }
    );
  }

  return formatDrawingResponse(drawing);
}

async function updateStatus(id, { status }) {
  const parsedId = parseInt(id, 10);
  if (Number.isNaN(parsedId)) {
    throw new Error('Invalid inquiry ID');
  }

  const inquiry = await Inquiry.findByPk(parsedId);
  if (!inquiry) {
    throw new Error('Inquiry not found');
  }

  if (status === 'Approved') {
    await promoteInquiryCustomer(parsedId);
  }

  await inquiry.update({ status });

  const updatedInquiry = await Inquiry.findByPk(parsedId, {
    attributes: INQUIRY_LIST_ATTRIBUTES,
    include: listIncludes(),
  });

  return formatInquiryListItem(updatedInquiry);
}

async function calculateEstimation(data) {
  const errors = validateEstimationInput(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const drawingId = parseInt(data.drawing_id, 10);
  const drawing = await Drawing.findByPk(drawingId, {
    attributes: ['id', 'inquiry_id'],
  });
  if (!drawing) {
    throw new Error('Drawing not found');
  }

  const weight_kg = Number(data.weight_kg) || 0;
  const material_rate_per_kg = Number(data.material_rate_per_kg) || 80;
  const cut_length_m = Number(data.cut_length_m) || 0;
  const cutting_rate_per_m = Number(data.cutting_rate_per_m) || 50;
  const bend_count = Number(data.bend_count) || 0;
  const bending_rate_per_stroke = Number(data.bending_rate_per_stroke) || 15;
  const labour_hours = Number(data.labour_hours) || 0;
  const labour_rate_per_hour = Number(data.labour_rate_per_hour) || 150;
  const machine_hours = Number(data.machine_hours) || 0;
  const machine_rate_per_hour = Number(data.machine_rate_per_hour) || 800;
  const gas_rate_per_min = Number(data.gas_rate_per_min) || 10;
  const cutting_time_mins = Number(data.cutting_time_mins) || 0;
  const profit_margin_pct = Number(data.profit_margin_pct) || 20;

  const material_cost = weight_kg * material_rate_per_kg;
  const cutting_cost = cut_length_m * cutting_rate_per_m;
  const bending_cost = bend_count * bending_rate_per_stroke;
  const labour_cost = labour_hours * labour_rate_per_hour;
  const machine_cost = machine_hours * machine_rate_per_hour;
  const gas_cost = cutting_time_mins * gas_rate_per_min;
  const overhead_cost = (material_cost + cutting_cost + bending_cost) * 0.1;

  const total_estimated_cost =
    material_cost + cutting_cost + bending_cost + labour_cost + machine_cost + gas_cost + overhead_cost;

  const margin_multiplier = 1 + profit_margin_pct / 100;
  const quoted_price = total_estimated_cost * margin_multiplier;

  const inquiry_id = data.inquiry_id
    ? parseInt(data.inquiry_id, 10)
    : drawing.inquiry_id;

  const estimation = await Estimation.create({
    estimation_code: await generateFlatCode(Estimation, 'estimation_code', 'EST'),
    inquiry_id: inquiry_id || null,
    drawing_id: drawingId,
    material_cost,
    cutting_cost,
    bending_cost,
    labour_cost,
    machine_cost,
    gas_cost,
    overhead_cost,
    total_estimated_cost,
    profit_margin_pct,
    quoted_price,
  });

  if (inquiry_id) {
    await Inquiry.update(
      { status: 'Estimated' },
      { where: { id: inquiry_id, status: 'Received' } }
    );
  }

  return {
    message: 'Cost sheet estimation generated successfully',
    calculations: {
      material_cost,
      cutting_cost,
      bending_cost,
      labour_cost,
      machine_cost,
      gas_cost,
      overhead_cost,
      total_estimated_cost,
      quoted_price,
    },
    estimation: {
      id: estimation.id,
      estimation_code: estimation.estimation_code,
      inquiry_id: estimation.inquiry_id,
      drawing_id: estimation.drawing_id,
      total_estimated_cost: estimation.total_estimated_cost,
      quoted_price: estimation.quoted_price,
      profit_margin_pct: estimation.profit_margin_pct,
      created_at: estimation.created_at,
    },
  };
}

module.exports = {
  list,
  create,
  uploadDrawing,
  approveDrawing,
  updateStatus,
  promoteInquiryCustomer,
  calculateEstimation,
};
