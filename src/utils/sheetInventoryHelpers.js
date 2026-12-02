const THICKNESS_UNITS = ['mm', 'cm', 'inch'];

function normalizeThicknessUnit(unit) {
  const value = String(unit || 'mm').trim().toLowerCase();
  if (value === 'in' || value === 'inches' || value === '"') return 'inch';
  if (value === 'centimeter' || value === 'centimeters' || value === 'cms') return 'cm';
  if (value === 'millimeter' || value === 'millimeters' || value === 'mms') return 'mm';
  return value;
}

function toThicknessMm(thickness, unit = 'mm') {
  const normalizedUnit = normalizeThicknessUnit(unit);
  const value = Number(thickness);
  if (!Number.isFinite(value) || value <= 0) {
    return { error: 'Thickness must be greater than zero' };
  }
  if (!THICKNESS_UNITS.includes(normalizedUnit)) {
    return { error: 'Thickness unit must be mm, cm, or inch' };
  }

  let thickness_mm;
  if (normalizedUnit === 'cm') {
    thickness_mm = value * 10;
  } else if (normalizedUnit === 'inch') {
    thickness_mm = value * 25.4;
  } else {
    thickness_mm = value;
  }

  return {
    thickness: Number(value.toFixed(4)),
    thickness_unit: normalizedUnit,
    thickness_mm: Number(thickness_mm.toFixed(2)),
  };
}

function parseThicknessInput(thickness, unit) {
  if (thickness == null || thickness === '') {
    return { error: 'Thickness is required' };
  }

  if (typeof thickness === 'number') {
    return toThicknessMm(thickness, unit || 'mm');
  }

  const raw = String(thickness).replace(/,/g, '.').trim();
  const match = raw.match(/(\d+(?:\.\d+)?)\s*(mm|cm|inch|in|")?/i);
  if (!match) {
    return { error: 'Invalid thickness value' };
  }

  const parsedUnit = unit || match[2] || 'mm';
  return toThicknessMm(parseFloat(match[1]), parsedUnit);
}

/** @deprecated Use parseThicknessInput — kept for production / cost callers */
function parseThicknessMm(thickness) {
  return parseThicknessInput(thickness, 'mm');
}

function parseSheetSize(sheetSize) {
  if (!sheetSize) {
    return { error: 'Sheet size is required (e.g. 2000 x 1000)' };
  }

  const normalized = String(sheetSize)
    .toLowerCase()
    .replace(/mm/g, '')
    .replace(/×/g, 'x')
    .replace(/\*/g, 'x')
    .trim();

  const match = normalized.match(/(\d+(?:\.\d+)?)\s*[xX]\s*(\d+(?:\.\d+)?)/);
  if (!match) {
    return { error: 'Invalid sheet size format. Use e.g. 2000 x 1000' };
  }

  const length_mm = Math.round(parseFloat(match[1]));
  const width_mm = Math.round(parseFloat(match[2]));

  if (!length_mm || !width_mm || length_mm <= 0 || width_mm <= 0) {
    return { error: 'Sheet length and width must be positive numbers' };
  }

  return { length_mm, width_mm };
}

function parseSheetDimensions({ sheet_size, sheet_length, sheet_width, length_mm, width_mm }) {
  const length = sheet_length ?? length_mm;
  const width = sheet_width ?? width_mm;

  if (length != null && length !== '' && width != null && width !== '') {
    const parsedLength = Math.round(Number(length));
    const parsedWidth = Math.round(Number(width));
    if (!parsedLength || !parsedWidth || parsedLength <= 0 || parsedWidth <= 0) {
      return { error: 'Sheet length and width must be greater than zero' };
    }
    return { length_mm: parsedLength, width_mm: parsedWidth };
  }

  return parseSheetSize(sheet_size);
}

function formatSheetSize(length_mm, width_mm) {
  return `${length_mm} × ${width_mm}`;
}

function computeStockStatus(quantityOnHand, minimumStock) {
  const qty = Number(quantityOnHand) || 0;
  const min = Number(minimumStock) || 0;
  if (qty === 0) return 'OUT OF STOCK';
  if (qty <= min) return 'LOW STOCK';
  return 'OK';
}

function formatStockRow(stock) {
  if (!stock) return null;
  const plain = stock.get ? stock.get({ plain: true }) : stock;
  const thickness = Number(plain.thickness != null ? plain.thickness : plain.thickness_mm);
  const thicknessUnit = normalizeThicknessUnit(plain.thickness_unit || 'mm');
  const quantity = plain.quantity_on_hand;
  const minStock = plain.min_stock_level;
  const status = computeStockStatus(quantity, minStock);

  let item_names = null;
  if (plain.material?.items && plain.material.items.length > 0) {
    item_names = [...new Set(plain.material.items.map(i => i.item_name))].join(', ');
  }

  return {
    id: plain.id,
    customer_id: plain.customer_id || null,
    customer_name: plain.customer?.company_name || plain.customer?.name || null,
    customer_code: plain.customer?.customer_code || null,
    material_id: plain.material_id,
    material_name: plain.material?.material_name || plain.material_name || null,
    material_code: plain.material?.material_code || plain.material_code || null,
    item_names,
    thickness,
    thickness_unit: thicknessUnit,
    thickness_mm: Number(plain.thickness_mm),
    sheet_length: plain.length_mm,
    sheet_width: plain.width_mm,
    length_mm: plain.length_mm,
    width_mm: plain.width_mm,
    sheet_size: formatSheetSize(plain.length_mm, plain.width_mm),
    current_quantity: quantity,
    quantity_on_hand: quantity,
    minimum_stock: minStock,
    min_stock_level: minStock,
    remarks: plain.remarks || null,
    status,
    is_low_stock: status === 'LOW STOCK' || status === 'OUT OF STOCK',
    created_by: plain.created_by || null,
    created_by_name: plain.createdByUser?.full_name || plain.createdByUser?.username || null,
    createdByUser: plain.createdByUser
      ? {
        id: plain.createdByUser.id,
        full_name: plain.createdByUser.full_name,
        username: plain.createdByUser.username || null,
      }
      : null,
    created_at: plain.created_at || plain.createdAt || null,
    updated_at: plain.updated_at || plain.updatedAt || null,
  };
}

function formatLedgerAction(entry) {
  const type = entry.transaction_type;
  if (type === 'ADJUST') return 'Adjustment';
  if (type === 'OUT') {
    return entry.reference_type === 'CUTTING' ? 'Cutting' : 'Production';
  }
  if (type === 'IN') {
    if (entry.reference_type === 'CUTTING') return 'Cutting Rollback';
    const previous = Number(entry.balance_after) - Number(entry.quantity);
    if (previous <= 0) return 'Opening Stock';
    const notes = String(entry.notes || '').toLowerCase();
    if (notes.includes('purchase')) return 'Purchase';
    return 'Stock In';
  }
  return type;
}

function formatLedgerRow(entry) {
  if (!entry) return null;
  const plain = entry.get ? entry.get({ plain: true }) : entry;
  const quantity = plain.quantity;
  return {
    id: plain.id,
    sheet_stock_id: plain.sheet_stock_id,
    transaction_type: plain.transaction_type,
    action: formatLedgerAction(plain),
    quantity,
    quantity_display: `${quantity > 0 ? '+' : ''}${quantity}`,
    balance_after: plain.balance_after,
    reference_type: plain.reference_type,
    reference_id: plain.reference_id,
    remarks: plain.notes,
    notes: plain.notes,
    created_by: plain.created_by,
    createdByUser: plain.createdByUser
      ? {
        id: plain.createdByUser.id,
        full_name: plain.createdByUser.full_name,
        username: plain.createdByUser.username || null,
      }
      : null,
    created_at: plain.created_at || plain.createdAt || null,
  };
}

module.exports = {
  THICKNESS_UNITS,
  normalizeThicknessUnit,
  toThicknessMm,
  parseThicknessInput,
  parseThicknessMm,
  parseSheetSize,
  parseSheetDimensions,
  formatSheetSize,
  computeStockStatus,
  formatStockRow,
  formatLedgerAction,
  formatLedgerRow,
};
