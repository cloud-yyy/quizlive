const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const PlayerAnswer = sequelize.define(
  'PlayerAnswer',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    questionId: { type: DataTypes.INTEGER, allowNull: false }, // no FK: questions may be deleted later
    selectedOptionIds: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    isCorrect: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    timeMs: { type: DataTypes.INTEGER, allowNull: true },
    points: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  { tableName: 'player_answers', updatedAt: false },
);

module.exports = PlayerAnswer;
