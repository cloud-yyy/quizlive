const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const Player = sequelize.define(
  'Player',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    nickname: { type: DataTypes.STRING(20), allowNull: false },
    score: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    correctCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    rank: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'players' },
);

module.exports = Player;
