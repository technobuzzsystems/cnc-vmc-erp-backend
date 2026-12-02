const { parseSheetSize, parseThicknessMm } = require('../utils/sheetInventoryHelpers');
const { decimalToNumber } = require('../utils/decimalHelpers');

function roundCurrency(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.round(numeric * 100) / 100;
}

function roundWeight(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.round(numeric * 1000000) / 1000000;
}

function positiveNumber(value) {
  const numeric = decimalToNumber(value);
  if (numeric == null || numeric < 0) return 0;
  return numeric;
}

function formatFormulaNumber(value, decimals = 3) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '0';
  return numeric.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

function calculateJobCost({
  sheetLengthMm = 0,
  sheetWidthMm = 0,
  numOfSheets = 1,
  thicknessMm = 0,
  density = 0,
  materialRate = null,
  cuttingLengthMm = 0,
  cuttingRate = null,
  punchCount = 0,
  bendingCostManual = 0,
  cuttingCostManual = null,
  requireCuttingRate = true,
  requireMaterialRate = true,
}) {
  const errors = [];
  const warnings = [];

  const sheetLength = positiveNumber(sheetLengthMm);
  const sheetWidth = positiveNumber(sheetWidthMm);
  const sheets = Math.max(1, parseInt(numOfSheets, 10) || 1);
  const thickness = positiveNumber(thicknessMm);
  const matDensity = positiveNumber(density);
  const punches = positiveNumber(punchCount);
  const cutLength = positiveNumber(cuttingLengthMm);
  const bendingCost = roundCurrency(positiveNumber(bendingCostManual));

  const matRate = decimalToNumber(materialRate);
  const cutRate = decimalToNumber(cuttingRate);
  const hasManualCutting = cuttingCostManual != null && cuttingCostManual !== ''
    && Number.isFinite(Number(cuttingCostManual))
    && Number(cuttingCostManual) >= 0;
  const manualCutting = hasManualCutting ? roundCurrency(Number(cuttingCostManual)) : null;

  if (requireMaterialRate && (matRate == null || matRate <= 0)) {
    errors.push('Material Rate Not Configured.');
  }
  if (requireCuttingRate && !hasManualCutting) {
    if (cutRate == null || cutRate <= 0) {
      errors.push('Cutting Rate Not Configured. Set customer Cutting Rate (e.g. 0.015) in Customer Rate Master.');
    }
  }

  if (sheetLength <= 0 || sheetWidth <= 0) {
    warnings.push('Cutting size (length × breadth) is required for material weight.');
  }
  if (thickness <= 0) {
    warnings.push('Thickness is required for cost calculation.');
  }
  if (matDensity <= 0) {
    warnings.push('Material density is not configured in Material Master.');
  }
  if (cutLength <= 0) {
    warnings.push('Cutting length from the production report is required for cutting cost.');
  }

  let materialWeight = 0;
  if (sheetLength > 0 && sheetWidth > 0 && thickness > 0 && matDensity > 0) {
    materialWeight = roundWeight((sheetLength * sheetWidth * thickness * matDensity) / 1000000);
  }

  const materialCost = matRate != null && matRate > 0
    ? roundCurrency(materialWeight * matRate)
    : 0;

  const calculatedCutting = cutLength > 0 && cutRate != null && cutRate > 0 && thickness > 0
    ? roundCurrency(cutLength * thickness * cutRate)
    : 0;
  const cuttingCost = manualCutting != null ? manualCutting : calculatedCutting;

  const punchCost = punches > 0 ? roundCurrency(punches) : 0;

  const totalJobCost = roundCurrency(materialCost + cuttingCost + punchCost + bendingCost);

  const sheetFormula = sheetLength > 0 && sheetWidth > 0 && thickness > 0 && matDensity > 0
    ? `${formatFormulaNumber(sheetLength)} × ${formatFormulaNumber(sheetWidth)} × ${formatFormulaNumber(thickness)} × ${formatFormulaNumber(matDensity)} / 1,000,000 = ${formatFormulaNumber(materialWeight, 3)} Kg`
    : null;

  const formulas = {
    materialWeight: sheetFormula,
    materialCost: materialWeight > 0 && matRate != null && matRate > 0
      ? `${formatFormulaNumber(materialWeight, 3)} × ${formatFormulaNumber(matRate, 4)} = ₹${formatFormulaNumber(materialCost, 2)}`
      : null,
    cuttingCost: manualCutting != null
      ? `Manual entry = ₹${formatFormulaNumber(cuttingCost, 2)}`
      : (cutLength > 0 && cutRate != null && cutRate > 0 && thickness > 0
        ? `${formatFormulaNumber(cutLength)} × ${formatFormulaNumber(thickness)} × ${formatFormulaNumber(cutRate, 4)} = ₹${formatFormulaNumber(cuttingCost, 2)}`
        : null),
    punchCost: punches > 0
      ? `PunchNum (report) = ₹${formatFormulaNumber(punchCost, 2)}`
      : null,
    bendingCost: bendingCost > 0 ? `Manual entry = ₹${formatFormulaNumber(bendingCost, 2)}` : null,
  };

  return {
    materialWeight,
    materialCost,
    cuttingCost,
    punchCost,
    bendingCost,
    totalJobCost,
    errors,
    warnings,
    formulas,
    inputs: {
      sheetLengthMm: sheetLength,
      sheetWidthMm: sheetWidth,
      numOfSheets: sheets,
      thicknessMm: thickness,
      density: matDensity,
      cuttingLengthMm: cutLength,
      punchCount: punches,
      materialRate: matRate,
      cuttingRate: cutRate,
      bendingCostManual: bendingCost,
      cuttingCostManual: manualCutting,
    },
  };
}

function parseSheetDimensions(sheetSize) {
  if (!sheetSize) {
    return { sheetLengthMm: 0, sheetWidthMm: 0 };
  }

  const parsed = parseSheetSize(sheetSize);
  if (parsed.error) {
    return { sheetLengthMm: 0, sheetWidthMm: 0 };
  }

  return {
    sheetLengthMm: parsed.length_mm,
    sheetWidthMm: parsed.width_mm,
  };
}

function resolveReportCuttingDimensions(productionReport) {
  const sheetDims = parseSheetDimensions(productionReport?.sheet_size);
  const cuttingSize = productionReport?.cutting_size?.trim();
  if (cuttingSize) {
    const fromCutting = parseSheetDimensions(cuttingSize);
    if (fromCutting.sheetLengthMm >= 10 && fromCutting.sheetWidthMm >= 10) {
      const sameAsSheet = fromCutting.sheetLengthMm === sheetDims.sheetLengthMm
        && fromCutting.sheetWidthMm === sheetDims.sheetWidthMm;
      if (!sameAsSheet) {
        return fromCutting;
      }
    }
  }
  return parseSheetDimensions(productionReport?.sheet_size);
}

/** Prefer CuttingSize from the production report; ignore stale part_length/part_width that match SheetSize. */
function resolveChargeInputDimensions(jobCard, productionReport, overrides = {}) {
  const plain = jobCard?.get ? jobCard.get({ plain: true }) : jobCard;
  const fromCutting = resolveReportCuttingDimensions(productionReport);
  const fromSheetOnly = parseSheetDimensions(productionReport?.sheet_size);
  const cuttingSizeRaw = productionReport?.cutting_size?.trim();

  const overrideLen = overrides.sheetLengthMm != null ? positiveNumber(overrides.sheetLengthMm) : 0;
  const overrideWid = overrides.sheetWidthMm != null ? positiveNumber(overrides.sheetWidthMm) : 0;
  const savedLen = positiveNumber(plain?.part_length_mm);
  const savedWid = positiveNumber(plain?.part_width_mm);

  const candidateLen = overrideLen > 0 ? overrideLen : savedLen;
  const candidateWid = overrideWid > 0 ? overrideWid : savedWid;

  if (cuttingSizeRaw && fromCutting.sheetLengthMm > 0 && fromCutting.sheetWidthMm > 0) {
    const matchesStaleSheet =
      candidateLen > 0
      && candidateWid > 0
      && candidateLen === fromSheetOnly.sheetLengthMm
      && candidateWid === fromSheetOnly.sheetWidthMm
      && (fromCutting.sheetLengthMm !== candidateLen || fromCutting.sheetWidthMm !== candidateWid);

    if (matchesStaleSheet || candidateLen <= 0 || candidateWid <= 0) {
      return fromCutting;
    }
    return { sheetLengthMm: candidateLen, sheetWidthMm: candidateWid };
  }

  if (candidateLen > 0 && candidateWid > 0) {
    return { sheetLengthMm: candidateLen, sheetWidthMm: candidateWid };
  }
  return fromCutting;
}

function parseReportThickness(thickness, fallbackThicknessMm) {
  if (thickness != null && thickness !== '') {
    const parsed = parseThicknessMm(thickness);
    if (!parsed.error) {
      return parsed.thickness_mm;
    }
  }

  return positiveNumber(fallbackThicknessMm);
}

function customerRatesConfigured(customer) {
  if (!customer) return false;
  const value = decimalToNumber(customer.cutting_rate);
  return value != null && value > 0;
}

module.exports = {
  roundCurrency,
  calculateJobCost,
  parseSheetDimensions,
  resolveReportCuttingDimensions,
  resolveChargeInputDimensions,
  parseReportThickness,
  customerRatesConfigured,
};
