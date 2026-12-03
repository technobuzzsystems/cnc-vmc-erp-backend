const { isValidPositiveInteger } = require('./customer.validation');

function validatePurchaseOrder(data, isUpdate = false) {
  const errors = [];

  if (!isUpdate || data.vendor_id !== undefined) {
    if (!data.vendor_id || !isValidPositiveInteger(data.vendor_id)) {
      errors.push('A valid vendor is required');
    }
  }

  if (!isUpdate || data.po_date !== undefined) {
    if (!data.po_date) {
      errors.push('PO date is required');
    }
  }

  if (!data.items || !Array.isArray(data.items) || data.items.length === 0) {
    if (!isUpdate) {
      errors.push('At least one purchase order item is required');
    }
  } else {
    data.items.forEach((item, index) => {
      if (!item.item_id || !isValidPositiveInteger(item.item_id)) {
        errors.push(`Item at index ${index}: a valid item_id is required`);
      }

      const quantity = parseFloat(item.quantity);
      if (Number.isNaN(quantity) || quantity <= 0) {
        errors.push(`Item at index ${index}: quantity must be greater than 0`);
      }

      const price = parseFloat(item.current_purchase_price);
      if (Number.isNaN(price) || price <= 0) {
        errors.push(`Item at index ${index}: current purchase price must be greater than 0`);
      }
    });
  }

  return errors;
}

module.exports = { validatePurchaseOrder };
