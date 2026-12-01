const { DataTypes } = require('sequelize');
const sequelize = require('../db');

// Persistent copy of suspicious-activity events (also written to logs/security.log).
const SecurityLog = sequelize.define(
  'SecurityLog',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    event: { type: DataTypes.STRING(60), allowNull: false },
    ip: { type: DataTypes.STRING(64), allowNull: true },
    userAgent: { type: DataTypes.STRING(300), allowNull: true },
    method: { type: DataTypes.STRING(10), allowNull: true },
    path: { type: DataTypes.STRING(300), allowNull: true },
    userId: { type: DataTypes.INTEGER, allowNull: true },
    meta: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
  },
  { tableName: 'security_logs', updatedAt: false, indexes: [{ fields: ['createdAt'] }] },
);

module.exports = SecurityLog;
