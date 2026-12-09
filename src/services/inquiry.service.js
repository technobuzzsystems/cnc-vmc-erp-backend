const { sequelize, Inquiry, Drawing, Estimation, Customer } = require('../models');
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
const { roundMoney } = require('../utils/mathHelpers');
const {
  generateInquiryCode,
  generateDrawingCode,
  INQUIRY_LIST_ATTRIBUTES,
  CUSTOMER_LIST_ATTRIBUTES,
  DRAWING_LIST_ATTRIBUTES,
  ESTIMATION_LIST_ATTRIBUTES,
  formatDrawingResponse,
  formatEstimationResponse,
  formatInquiryListItem,
} = require('../utils/inquiryHelpers');
const routeCardService = require('./routeCard.service');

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
    {
      model: Estimation,
      as: 'estimations',
      attributes: ESTIMATION_LIST_ATTRIBUTES,
      separate: true,
      order: [['id', 'DESC']],
    },
  ];
}

function buildListWhere({ search, status, source, customer_id }) {
  const where = {};
  if (status) where.status = status;
  if (source) where.source = source;
  if (customer_id) where.customer_id = parseInt(customer_id, 10);

  if (search) {
    const term = `%${search.trim()}%`;
    where[Op.or] = [
      { inquiry_code: { [Op.iLike]: term } },
      { part_name: { [Op.iLike]: term } },
      { part_number: { [Op.iLike]: term } },
      { notes: { [Op.iLike]: term } },
      { company_name: { [Op.iLike]: term } },
      { customer_name: { [Op.iLike]: term } },
      { mobile: { [Op.iLike]: term } },
      { '$customer.company_name$': { [Op.iLike]: term } },
      { '$customer.name$': { [Op.iLike]: term } },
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

async function getById(id) {
  const inquiry = await Inquiry.findByPk(parseInt(id, 10), {
    attributes: INQUIRY_LIST_ATTRIBUTES,
    include: listIncludes(),
  });
  return inquiry ? formatInquiryListItem(inquiry) : null;
}

async function promoteInquiryCustomer(inquiryId, transaction = null) {
  const inquiry = await Inquiry.findByPk(inquiryId, { transaction });
  if (!inquiry) return null;
  if (inquiry.customer_id) return inquiry.customer_id;

  let customer = null;
  if (inquiry.mobile && inquiry.mobile.trim()) {
    customer = await Customer.findOne({ where: { mobile: inquiry.mobile.trim() }, transaction });
  }
  if (!customer && inquiry.company_name && inquiry.company_name.trim()) {
    customer = await Customer.findOne({
      where: { company_name: { [Op.iLike]: inquiry.company_name.trim() } },
      transaction,
    });
  }

  if (!customer) {
    const generatedCode = await generateCustomerCode();
    customer = await Customer.create(
      {
        customer_code: generatedCode,
        company_name: inquiry.company_name?.trim() || inquiry.customer_name?.trim() || 'Customer',
        name: inquiry.customer_name?.trim() || inquiry.company_name?.trim() || null,
        contact_person: inquiry.customer_name?.trim() || null,
        mobile: inquiry.mobile?.trim() || '0000000000',
        email: inquiry.email?.trim() || null,
        gst_number: inquiry.gst_number?.trim() || null,
        address: inquiry.address?.trim() || null,
        outstanding_amount: 0.0,
      },
      { transaction }
    );
  }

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
    if (!matchedCustomer) throw new Error('Customer not found');
  } else if (data.mobile && String(data.mobile).trim()) {
    matchedCustomer = await Customer.findOne({
      where: { mobile: String(data.mobile).trim() },
      attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address', 'is_blocked', 'blocked_reason'],
    });
  } else if (data.company_name && String(data.company_name).trim()) {
    matchedCustomer = await Customer.findOne({
      where: { company_name: { [Op.iLike]: String(data.company_name).trim() } },
      attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address', 'is_blocked', 'blocked_reason'],
    });
  }

  if (matchedCustomer) {
    const { assertCustomerNotBlocked } = require('./customerBlock.service');
    assertCustomerNotBlocked(matchedCustomer);
  }

  const inquiry = await Inquiry.create({
    inquiry_code: await generateInquiryCode(Inquiry),
    customer_id: matchedCustomer ? matchedCustomer.id : null,
    company_name: data.company_name?.trim() || matchedCustomer?.company_name || null,
    customer_name: data.customer_name?.trim() || matchedCustomer?.name || null,
    mobile: data.mobile?.trim() || matchedCustomer?.mobile || null,
    email: data.email?.trim() || matchedCustomer?.email || null,
    gst_number: data.gst_number?.trim() || matchedCustomer?.gst_number || null,
    address: data.address?.trim() || matchedCustomer?.address || null,
    part_name: data.part_name?.trim() || null,
    part_number: data.part_number?.trim() || null,
    material_grade: data.material_grade?.trim() || null,
    quantity: Math.max(1, parseInt(data.quantity || 1, 10)),
    valid_until: data.valid_until || null,
    source: data.source || 'Manual',
    status: data.status || 'Draft',
    notes: data.notes?.trim() || null,
  });

  return getById(inquiry.id);
}

async function uploadDrawing({ inquiry_id, filename, file_type, version, file_path }) {
  const parsedInquiryId = inquiry_id ? parseInt(inquiry_id, 10) : null;
  const errors = validateDrawingUpload({ inquiry_id: parsedInquiryId, file_type });
  if (errors.length > 0) throw new Error(errors.join(', '));
  if (!file_path) throw new Error('File upload is required');

  if (parsedInquiryId) {
    const inquiry = await Inquiry.findByPk(parsedInquiryId, { attributes: ['id'] });
    if (!inquiry) throw new Error('Inquiry not found');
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
  if (Number.isNaN(parsedId)) return null;

  const drawing = await Drawing.findByPk(parsedId, { attributes: DRAWING_LIST_ATTRIBUTES });
  if (!drawing) return null;

  await drawing.update({ is_approved: true, approved_by: approvedBy });

  if (drawing.inquiry_id) {
    await promoteInquiryCustomer(drawing.inquiry_id);
    await Inquiry.update(
      { status: 'Approved' },
      { where: { id: drawing.inquiry_id, status: { [Op.notIn]: ['Rejected', 'Converted'] } } }
    );
  }

  return formatDrawingResponse(drawing);
}

async function updateStatus(id, { status, notes }) {
  const parsedId = parseInt(id, 10);
  if (Number.isNaN(parsedId)) throw new Error('Invalid inquiry ID');

  const inquiry = await Inquiry.findByPk(parsedId);
  if (!inquiry) throw new Error('Inquiry not found');

  if (status === 'Approved') {
    await promoteInquiryCustomer(parsedId);
  }

  const updates = { status };
  if (notes !== undefined) updates.notes = notes;
  await inquiry.update(updates);

  return getById(parsedId);
}

const DEFAULT_PROCESS_SEQUENCE = ['HEAT_TREATMENT', 'RUSTING', 'CNC_QC', 'VMC_QC', 'COATING'];

function normalizeProcessSequence(seq) {
  if (!Array.isArray(seq)) return [...DEFAULT_PROCESS_SEQUENCE];
  const valid = seq.filter((k) => DEFAULT_PROCESS_SEQUENCE.includes(k));
  const missing = DEFAULT_PROCESS_SEQUENCE.filter((k) => !valid.includes(k));
  return [...new Set([...valid, ...missing])];
}

async function saveProcessFlow(id, payload = {}) {
  const parsedId = parseInt(id, 10);
  if (Number.isNaN(parsedId)) {
    const err = new Error('Invalid quotation ID');
    err.statusCode = 400;
    throw err;
  }

  const inquiry = await Inquiry.findByPk(parsedId);
  if (!inquiry) {
    const err = new Error('Quotation / Inquiry not found');
    err.statusCode = 404;
    throw err;
  }

  const cncRequired = payload.cnc_required !== false;
  const vmcRequired = payload.vmc_required !== false;
  if (!cncRequired && !vmcRequired) {
    const err = new Error('At least one of CNC or VMC must be selected in the Job Card Process Flow.');
    err.statusCode = 400;
    throw err;
  }

  const heatTreatmentRequired = Boolean(payload.heat_treatment_required);
  const rustingRequired = Boolean(payload.rusting_required);
  const coatingRequired = Boolean(payload.coating_required);

  const flow = {
    heat_treatment_required: heatTreatmentRequired,
    heat_treatment_mode: payload.heat_treatment_mode === 'VENDOR' ? 'VENDOR' : 'IN_HOUSE',
    heat_treatment_vendor_id: heatTreatmentRequired && payload.heat_treatment_mode === 'VENDOR' && payload.heat_treatment_vendor_id
      ? Number(payload.heat_treatment_vendor_id)
      : null,
    heat_treatment_department: heatTreatmentRequired && payload.heat_treatment_mode !== 'VENDOR'
      ? String(payload.heat_treatment_department || '').trim() || null
      : null,
    rusting_required: rustingRequired,
    rusting_type: String(payload.rusting_type || 'Anti-Rust Oil Dip').trim(),
    rusting_mode: payload.rusting_mode === 'VENDOR' ? 'VENDOR' : 'IN_HOUSE',
    rusting_vendor_id: rustingRequired && payload.rusting_mode === 'VENDOR' && payload.rusting_vendor_id
      ? Number(payload.rusting_vendor_id)
      : null,
    rusting_department: rustingRequired && payload.rusting_mode !== 'VENDOR'
      ? String(payload.rusting_department || '').trim() || null
      : null,
    cnc_required: cncRequired,
    vmc_required: vmcRequired,
    coating_required: coatingRequired,
    coating_type: coatingRequired ? String(payload.coating_type || 'Black Oxide').trim() : 'None',
    coating_mode: payload.coating_mode === 'IN_HOUSE' ? 'IN_HOUSE' : 'VENDOR',
    coating_vendor_id: coatingRequired && payload.coating_mode !== 'IN_HOUSE' && payload.coating_vendor_id
      ? Number(payload.coating_vendor_id)
      : null,
    coating_department: coatingRequired && payload.coating_mode === 'IN_HOUSE'
      ? String(payload.coating_department || '').trim() || null
      : null,
    process_sequence: normalizeProcessSequence(payload.process_sequence),
    configured_at: new Date().toISOString(),
  };

  await inquiry.update({ process_flow: flow });
  return getById(parsedId);
}

/**
 * Stage 1: CNC & VMC Quotation Cost Calculation
 * Total Cost = RM + Heat Treat + Roughing + CNC + VMC + Coating + Marking + Overhead
 * Quoted Price = Total Cost * (1 + Profit Margin %)
 */
async function calculateEstimation(data) {
  const errors = validateEstimationInput(data);
  if (errors.length > 0) throw new Error(errors.join(', '));

  let drawing = null;
  if (data.drawing_id) {
    drawing = await Drawing.findByPk(parseInt(data.drawing_id, 10), { attributes: ['id', 'inquiry_id'] });
    if (!drawing) throw new Error('Drawing not found');
  }

  const inquiry_id = data.inquiry_id ? parseInt(data.inquiry_id, 10) : drawing?.inquiry_id || null;
  const inquiry = inquiry_id ? await Inquiry.findByPk(inquiry_id) : null;

  if (inquiry && !inquiry.process_flow) {
    const err = new Error('Please select and save the Job Card Process Flow first before opening the Cost Sheet.');
    err.statusCode = 400;
    throw err;
  }

  const flow = inquiry?.process_flow || null;
  const allowHt = flow ? Boolean(flow.heat_treatment_required) : true;
  const allowRust = flow ? Boolean(flow.rusting_required) : true;
  const allowCnc = flow ? flow.cnc_required !== false : true;
  const allowVmc = flow ? flow.vmc_required !== false : true;
  const allowCoat = flow ? Boolean(flow.coating_required) : true;

  const quantity = Math.max(1, parseInt(data.quantity ?? inquiry?.quantity ?? 1, 10));
  const rm_weight_kg = Number(data.rm_weight_kg || 0);
  const rm_rate_per_kg = Number(data.rm_rate_per_kg || 0);
  const material_cost =
    data.material_cost != null ? roundMoney(data.material_cost) : roundMoney(rm_weight_kg * rm_rate_per_kg);

  const heat_treatment_cost = allowHt ? roundMoney(data.heat_treatment_cost || 0) : 0;
  const rusting_cost = allowRust ? roundMoney(data.rusting_cost || 0) : 0;

  const roughing_hours = Number(data.roughing_hours || 0);
  const roughing_rate = Number(data.roughing_rate || 0);
  const roughing_cost =
    data.roughing_cost != null ? roundMoney(data.roughing_cost) : roundMoney(roughing_hours * roughing_rate);

  const cnc_hours = allowCnc ? Number(data.cnc_hours || 0) : 0;
  const cnc_rate = allowCnc ? Number(data.cnc_rate || 850) : 0;
  const cnc_cost = allowCnc
    ? data.cnc_cost != null
      ? roundMoney(data.cnc_cost)
      : roundMoney(cnc_hours * cnc_rate)
    : 0;

  const vmc_hours = allowVmc ? Number(data.vmc_hours || 0) : 0;
  const vmc_rate = allowVmc ? Number(data.vmc_rate || 1200) : 0;
  const vmc_cost = allowVmc
    ? data.vmc_cost != null
      ? roundMoney(data.vmc_cost)
      : roundMoney(vmc_hours * vmc_rate)
    : 0;

  const coating_cost = allowCoat ? roundMoney(data.coating_cost || 0) : 0;
  const marking_cost = roundMoney(data.marking_cost || 0);

  const directCost =
    material_cost + heat_treatment_cost + rusting_cost + roughing_cost + cnc_cost + vmc_cost + coating_cost + marking_cost;
  const overhead_cost =
    data.overhead_cost != null ? roundMoney(data.overhead_cost) : roundMoney(directCost * 0.1);

  const total_estimated_cost = roundMoney(directCost + overhead_cost);
  const profit_margin_pct = Number(data.profit_margin_pct ?? 20);
  const quoted_price = roundMoney(total_estimated_cost * (1 + profit_margin_pct / 100));
  const unit_price = roundMoney(quoted_price / quantity);

  const priorCount = inquiry_id
    ? await Estimation.count({ where: { inquiry_id } })
    : 0;
  const revision_no = priorCount + 1;

  const estimation = await Estimation.create({
    estimation_code: await generateFlatCode(Estimation, 'estimation_code', 'EST'),
    inquiry_id,
    drawing_id: drawing?.id || null,
    revision_no,
    quantity,
    rm_weight_kg,
    rm_rate_per_kg,
    material_cost,
    heat_treatment_cost,
    roughing_hours,
    roughing_rate,
    roughing_cost,
    rusting_cost,
    cnc_hours,
    cnc_rate,
    cnc_cost,
    vmc_hours,
    vmc_rate,
    vmc_cost,
    coating_cost,
    marking_cost,
    overhead_cost,
    total_estimated_cost,
    profit_margin_pct,
    quoted_price,
    unit_price,
    remarks: data.remarks || null,
  });

  if (inquiry) {
    const nextStatus = revision_no > 1 && ['Quoted', 'Revised'].includes(inquiry.status) ? 'Revised' : 'Estimated';
    await inquiry.update({
      status: ['Approved', 'Converted'].includes(inquiry.status) ? inquiry.status : nextStatus,
      revision_no,
      quantity,
    });
  }

  return {
    message: 'CNC & VMC cost estimation generated successfully',
    estimation: formatEstimationResponse(estimation),
  };
}

async function reviseQuotation(inquiryId, data) {
  const inquiry = await Inquiry.findByPk(parseInt(inquiryId, 10));
  if (!inquiry) throw new Error('Inquiry not found');
  if (inquiry.status === 'Converted') {
    throw new Error('Cannot revise a quotation that has already been converted to a Route Card');
  }
  return calculateEstimation({ ...data, inquiry_id: inquiry.id });
}

/**
 * Stage 2: 1-Click Convert Approved Quote -> Customer PO & Auto-Generated 11-Stage Route Card
 */
async function convertQuoteToRouteCard(inquiryId, payload, user) {
  return sequelize.transaction(async (transaction) => {
    const inquiry = await Inquiry.findByPk(parseInt(inquiryId, 10), {
      include: [
        { model: Customer, as: 'customer' },
        { model: Drawing, as: 'drawings', order: [['id', 'DESC']] },
        { model: Estimation, as: 'estimations', order: [['id', 'DESC']] },
      ],
      transaction,
    });

    if (!inquiry) {
      const err = new Error('Quotation / Inquiry not found');
      err.statusCode = 404;
      throw err;
    }

    if (inquiry.status === 'Converted') {
      const err = new Error('This quotation has already been converted to a Route Card');
      err.statusCode = 400;
      throw err;
    }

    const customerId = await promoteInquiryCustomer(inquiry.id, transaction);
    const latestEst = (inquiry.estimations || []).sort((a, b) => b.id - a.id)[0] || null;
    const latestDrawing = (inquiry.drawings || []).sort((a, b) => b.id - a.id)[0] || null;
    const savedFlow = inquiry.process_flow || {};

    const poNo = payload.customer_po_no || inquiry.customer_po_no || null;
    const poDate = payload.customer_po_date || inquiry.customer_po_date || new Date().toISOString().slice(0, 10);

    await inquiry.update(
      {
        status: 'Converted',
        customer_po_no: poNo,
        customer_po_date: poDate,
        customer_po_file_url: payload.po_file_url || inquiry.customer_po_file_url,
      },
      { transaction }
    );

    const defaultHtReq =
      payload.heat_treatment_required !== undefined
        ? Boolean(payload.heat_treatment_required)
        : savedFlow.heat_treatment_required !== undefined
          ? Boolean(savedFlow.heat_treatment_required)
          : Number(latestEst?.heat_treatment_cost || 0) > 0;
    const defaultRustingReq =
      payload.rusting_required !== undefined
        ? Boolean(payload.rusting_required)
        : savedFlow.rusting_required !== undefined
          ? Boolean(savedFlow.rusting_required)
          : Number(latestEst?.rusting_cost || 0) > 0;
    const defaultCoatingReq =
      payload.coating_required !== undefined
        ? Boolean(payload.coating_required)
        : savedFlow.coating_required !== undefined
          ? Boolean(savedFlow.coating_required)
          : payload.coating_type === 'None'
          ? false
          : Number(latestEst?.coating_cost || 0) > 0 || Boolean(payload.coating_type);
    let defaultCncReq =
      payload.cnc_required !== undefined
        ? Boolean(payload.cnc_required)
        : savedFlow.cnc_required !== undefined
          ? Boolean(savedFlow.cnc_required)
          : Number(latestEst?.cnc_hours || 0) > 0 || Number(latestEst?.cnc_cost || 0) > 0;
    let defaultVmcReq =
      payload.vmc_required !== undefined
        ? Boolean(payload.vmc_required)
        : savedFlow.vmc_required !== undefined
          ? Boolean(savedFlow.vmc_required)
          : Number(latestEst?.vmc_hours || 0) > 0 || Number(latestEst?.vmc_cost || 0) > 0;
    if (
      payload.cnc_required === undefined &&
      payload.vmc_required === undefined &&
      savedFlow.cnc_required === undefined &&
      savedFlow.vmc_required === undefined &&
      !defaultCncReq &&
      !defaultVmcReq
    ) {
      defaultCncReq = true;
      defaultVmcReq = true;
    }

    const routeCard = await routeCardService.createRouteCard(
      {
        customer_id: customerId,
        customer_name: inquiry.customer?.company_name || inquiry.company_name || inquiry.customer_name,
        inquiry_id: inquiry.id,
        estimation_id: latestEst?.id || null,
        quote_no: inquiry.inquiry_code,
        customer_po_no: poNo,
        customer_po_date: poDate,
        po_file_url: payload.po_file_url || inquiry.customer_po_file_url || null,
        part_name: payload.part_name || inquiry.part_name || `Part for ${inquiry.inquiry_code}`,
        part_number: payload.part_number || inquiry.part_number || null,
        drawing_no: payload.drawing_no || latestDrawing?.drawing_code || null,
        drawing_rev: payload.drawing_rev || (latestDrawing ? `Rev-${latestDrawing.version}` : null),
        drawing_file_url: payload.drawing_file_url || latestDrawing?.file_path || null,
        material_grade: payload.material_grade || inquiry.material_grade || null,
        quantity: payload.quantity || latestEst?.quantity || inquiry.quantity || 1,
        priority: payload.priority || 'Normal',
        due_date: payload.due_date || null,
        heat_treatment_required: defaultHtReq,
        heat_treatment_mode: payload.heat_treatment_mode || savedFlow.heat_treatment_mode || 'IN_HOUSE',
        heat_treatment_vendor_id: payload.heat_treatment_vendor_id || savedFlow.heat_treatment_vendor_id || null,
        heat_treatment_department: payload.heat_treatment_department || savedFlow.heat_treatment_department || null,
        heat_treatment_steps: payload.heat_treatment_steps,
        rusting_required: defaultRustingReq,
        rusting_type: payload.rusting_type || savedFlow.rusting_type || 'Anti-Rust Oil Dip',
        rusting_mode: payload.rusting_mode || savedFlow.rusting_mode || 'IN_HOUSE',
        rusting_vendor_id: payload.rusting_vendor_id || savedFlow.rusting_vendor_id || null,
        rusting_department: payload.rusting_department || savedFlow.rusting_department || null,
        coating_required: defaultCoatingReq,
        coating_type: defaultCoatingReq ? payload.coating_type || savedFlow.coating_type || 'Black Oxide' : 'None',
        coating_mode: payload.coating_mode || savedFlow.coating_mode || 'VENDOR',
        coating_vendor_id: payload.coating_vendor_id || savedFlow.coating_vendor_id || null,
        coating_department: payload.coating_department || savedFlow.coating_department || null,
        cnc_required: defaultCncReq,
        vmc_required: defaultVmcReq,
        process_sequence: payload.process_sequence || savedFlow.process_sequence,
        marking_type: payload.marking_type || 'Laser Marking',
        marking_text: payload.marking_text || null,
        unit_price: latestEst?.unit_price || 0,
        quoted_total: latestEst?.quoted_price || 0,
        estimated_total_cost: latestEst?.total_estimated_cost || 0,
        release_immediately: payload.release_immediately !== false,
        remarks: payload.remarks || inquiry.notes || null,
      },
      user,
      transaction
    );

    return {
      message: 'Quotation converted to Customer PO & 11-Stage Route Card successfully',
      inquiry_code: inquiry.inquiry_code,
      routeCard,
    };
  });
}

module.exports = {
  list,
  getById,
  create,
  uploadDrawing,
  approveDrawing,
  updateStatus,
  saveProcessFlow,
  promoteInquiryCustomer,
  calculateEstimation,
  reviseQuotation,
  convertQuoteToRouteCard,
};
