const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const STATUSES = ['lobby', 'running', 'finished', 'aborted'];

const Game = sequelize.define(
  'Game',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    pin: { type: DataTypes.STRING(6), allowNull: false },
    quizTitle: { type: DataTypes.STRING(120), allowNull: false },
    status: { type: DataTypes.ENUM(...STATUSES), allowNull: false, defaultValue: 'lobby' },
    // Frozen copy of the questions at the moment the game was created (the quiz may change later).
    snapshot: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    startedAt: { type: DataTypes.DATE, allowNull: true },
    finishedAt: { type: DataTypes.DATE, allowNull: true },
  },
  { tableName: 'games', indexes: [{ fields: ['pin'] }] },
);

Game.STATUSES = STATUSES;
module.exports = Game;
