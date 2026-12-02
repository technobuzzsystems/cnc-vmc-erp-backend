const { Op } = require('sequelize');

async function generateSequentialCode(model, fieldName, prefix, transaction = null) {
  const currentYear = new Date().getFullYear();
  const pattern = `${prefix}-${currentYear}-%`;
  const records = await model.findAll({
    attributes: [fieldName],
    where: {
      [fieldName]: {
        [Op.like]: pattern,
      },
    },
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });

  let maxSequence = 0;
  for (const record of records) {
    const value = record[fieldName];
    const match = value?.match(new RegExp(`^${prefix}-${currentYear}-(\\d+)$`));
    if (match) {
      maxSequence = Math.max(maxSequence, parseInt(match[1], 10));
    }
  }

  const sequence = String(maxSequence + 1).padStart(6, '0');
  return `${prefix}-${currentYear}-${sequence}`;
}

function roundToTwo(value) {
  return Math.round(parseFloat(value) * 100) / 100;
}

function calculateLineItemTotals({
  quantity,
  currentPurchasePrice,
  gstApplicable,
  cgstPct,
  sgstPct,
  igstPct,
}) {
  const qty = parseFloat(quantity);
  const price = parseFloat(currentPurchasePrice);
  const amount = roundToTwo(qty * price);

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  let totalGst = 0;
  let grandTotal = amount;

  if (gstApplicable) {
    cgstAmount = roundToTwo(amount * (parseFloat(cgstPct) / 100));
    sgstAmount = roundToTwo(amount * (parseFloat(sgstPct) / 100));
    igstAmount = roundToTwo(amount * (parseFloat(igstPct) / 100));
    totalGst = roundToTwo(cgstAmount + sgstAmount + igstAmount);
    grandTotal = roundToTwo(amount + totalGst);
  }

  return {
    amount,
    cgst_amount: cgstAmount,
    sgst_amount: sgstAmount,
    igst_amount: igstAmount,
    total_gst: totalGst,
    grand_total: grandTotal,
  };
}

function normalizeGstFields(gstApplicable, gstType, gstPercentage) {
  if (!gstApplicable) {
    return {
      gst_applicable: false,
      gst_type: null,
      gst_percentage: 0,
      cgst_pct: 0,
      sgst_pct: 0,
      igst_pct: 0,
    };
  }

  const gst = parseFloat(gstPercentage) || 0;
  const type = gstType === 'IGST' ? 'IGST' : 'CGST_SGST';

  if (type === 'IGST') {
    return {
      gst_applicable: true,
      gst_type: 'IGST',
      gst_percentage: gst,
      cgst_pct: 0,
      sgst_pct: 0,
      igst_pct: gst,
    };
  }

  const half = roundToTwo(gst / 2);
  return {
    gst_applicable: true,
    gst_type: 'CGST_SGST',
    gst_percentage: gst,
    cgst_pct: half,
    sgst_pct: half,
    igst_pct: 0,
  };
}

module.exports = {
  generateSequentialCode,
  roundToTwo,
  calculateLineItemTotals,
  normalizeGstFields,
};
