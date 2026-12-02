const Decimal = require('decimal.js');

/**
 * Safely rounds a monetary value to 2 decimal places using decimal.js.
 * Ensures no floating point inconsistencies (e.g. 1.005 -> 1.01).
 *
 * @param {number|string} value - The value to round
 * @returns {number} The rounded value as a JS float.
 */
function roundMoney(value) {
  if (!value) return 0;
  try {
    const d = new Decimal(value);
    if (d.isNegative()) {
      return 0; // Negative values are generally clamped to 0 for money in this ERP
    }
    return d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  } catch (err) {
    return 0;
  }
}

module.exports = {
  roundMoney,
};
