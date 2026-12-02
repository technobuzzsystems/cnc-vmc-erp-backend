function normalizeDecimalInput(value) {
  if (value === undefined || value === null) {
    return null;
  }

  let trimmed = String(value).trim().replace(/,/g, '');
  if (!trimmed) {
    return null;
  }

  if (/^-?\.\d+$/.test(trimmed)) {
    trimmed = trimmed.replace(/^(-?)\./, '$10.');
  } else if (/^-?\d+\.$/.test(trimmed)) {
    trimmed = `${trimmed}0`;
  }

  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return null;
  }

  return trimmed;
}

function decimalToNumber(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * Format a DECIMAL for API/UI display without padded scale zeros.
 * e.g. "0.01500000" → "0.015", "1.5000" → "1.5", "10.00000000" → "10"
 */
function stripTrailingDecimalZeros(decimalString) {
  if (!decimalString.includes('.')) {
    return decimalString;
  }
  return decimalString.replace(/0+$/, '').replace(/\.$/, '');
}

function formatDecimalValue(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const normalized = normalizeDecimalInput(value);
  if (normalized != null) {
    return stripTrailingDecimalZeros(normalized);
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }

  return stripTrailingDecimalZeros(String(numeric));
}

module.exports = {
  normalizeDecimalInput,
  decimalToNumber,
  formatDecimalValue,
  stripTrailingDecimalZeros,
};
