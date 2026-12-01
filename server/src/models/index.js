const sequelize = require('../db');
const User = require('./User');
const RefreshToken = require('./RefreshToken');
const Quiz = require('./Quiz');
const Question = require('./Question');
const Option = require('./Option');
const Game = require('./Game');
const Player = require('./Player');
const PlayerAnswer = require('./PlayerAnswer');
const SecurityLog = require('./SecurityLog');

User.hasMany(RefreshToken, { foreignKey: { name: 'userId', allowNull: false }, onDelete: 'CASCADE' });
RefreshToken.belongsTo(User, { foreignKey: 'userId' });

User.hasMany(Quiz, { foreignKey: { name: 'ownerId', allowNull: false }, as: 'quizzes', onDelete: 'CASCADE' });
Quiz.belongsTo(User, { foreignKey: 'ownerId', as: 'owner' });

Quiz.hasMany(Question, { foreignKey: { name: 'quizId', allowNull: false }, as: 'questions', onDelete: 'CASCADE' });
Question.belongsTo(Quiz, { foreignKey: 'quizId' });

Question.hasMany(Option, { foreignKey: { name: 'questionId', allowNull: false }, as: 'options', onDelete: 'CASCADE' });
Option.belongsTo(Question, { foreignKey: 'questionId' });

Quiz.hasMany(Game, { foreignKey: { name: 'quizId', allowNull: true }, onDelete: 'SET NULL' });
Game.belongsTo(Quiz, { foreignKey: 'quizId' });
User.hasMany(Game, { foreignKey: { name: 'hostId', allowNull: true }, as: 'hostedGames', onDelete: 'SET NULL' });
Game.belongsTo(User, { foreignKey: 'hostId', as: 'host' });

Game.hasMany(Player, { foreignKey: { name: 'gameId', allowNull: false }, as: 'players', onDelete: 'CASCADE' });
Player.belongsTo(Game, { foreignKey: 'gameId' });
User.hasMany(Player, { foreignKey: { name: 'userId', allowNull: true }, onDelete: 'SET NULL' });
Player.belongsTo(User, { foreignKey: 'userId' });

Player.hasMany(PlayerAnswer, { foreignKey: { name: 'playerId', allowNull: false }, as: 'answers', onDelete: 'CASCADE' });
PlayerAnswer.belongsTo(Player, { foreignKey: 'playerId' });

module.exports = { sequelize, User, RefreshToken, Quiz, Question, Option, Game, Player, PlayerAnswer, SecurityLog };
