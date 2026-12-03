const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const InvoiceRouteCard = sequelize.define(
  'InvoiceRouteCard',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    invoice_id: { type: DataTypes.INTEGER, allowNull: false },
    route_card_id: { type: DataTypes.INTEGER, allowNull: false },
    subtotal: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
    discount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
    taxable_amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
    tax_amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
    total_amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0.0 },
  },
  {
    tableName: 'invoice_route_cards',
    timestamps: true,
    underscored: true,
    indexes: [
      {
        unique: true,
        fields: ['invoice_id', 'route_card_id'],
        name: 'invoice_route_cards_invoice_rc_unique',
      },
    ],
  }
);

module.exports = InvoiceRouteCard;
