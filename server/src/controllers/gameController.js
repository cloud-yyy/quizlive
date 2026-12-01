const { Game, Player, PlayerAnswer } = require('../models');
const engine = require('../game/engine');
const { notFound, forbidden } = require('../utils/AppError');
const { security } = require('../utils/logger');

async function create(req, res) {
  const { game } = await engine.createGame({ quizId: req.valid.body.quizId, host: req.user });
  res.status(201).json({ game: { id: game.id, pin: game.pin, status: game.status, quizId: game.quizId, quizTitle: game.quizTitle } });
}

function publicInfo(req, res) {
  const info = engine.publicInfo(req.valid.params.pin);
  if (!info) throw notFound('Игра с таким PIN не найдена');
  res.json(info);
}

async function loadOwnedGame(req) {
  const game = await Game.findByPk(req.valid.params.id);
  if (!game) throw notFound('Game not found');
  if (game.hostId !== req.user.id && req.user.role !== 'admin') {
    security('foreign_resource_access', req, { gameId: game.id });
    throw forbidden('Only the host can see these results');
  }
  return game;
}

async function buildResults(game) {
  const players = await Player.findAll({ where: { gameId: game.id }, include: [{ model: PlayerAnswer, as: 'answers' }], order: [['rank', 'ASC NULLS LAST'], ['score', 'DESC'], ['nickname', 'ASC']] });
  const questions = game.snapshot.map((q, i) => {
    const answers = players.flatMap((p) => p.answers.filter((a) => a.questionId === q.id));
    const correct = answers.filter((a) => a.isCorrect).length;
    const times = answers.map((a) => a.timeMs).filter((t) => t !== null && t !== undefined);
    return {
      id: q.id,
      position: i + 1,
      text: q.text,
      type: q.type,
      correctAnswers: q.options.filter((o) => o.isCorrect).map((o) => o.text),
      answered: answers.length,
      correct,
      percentCorrect: players.length ? Math.round((correct / players.length) * 100) : 0,
      avgTimeMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    };
  });
  return {
    game: { id: game.id, pin: game.pin, quizTitle: game.quizTitle, status: game.status, startedAt: game.startedAt, finishedAt: game.finishedAt, questionCount: game.snapshot.length },
    leaderboard: players.map((p) => ({ id: p.id, rank: p.rank, nickname: p.nickname, score: p.score, correct: p.correctCount, answered: p.answers.length })),
    questions,
  };
}

async function results(req, res) {
  res.json(await buildResults(await loadOwnedGame(req)));
}

// Spreadsheet formula injection guard: cells that start with = + - @ are prefixed with an apostrophe.
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function exportCsv(req, res) {
  const game = await loadOwnedGame(req);
  const data = await buildResults(game);
  const header = ['Rank', 'Nickname', 'Score', 'Correct', 'Answered', `Questions (${data.game.questionCount})`];
  const lines = [header, ...data.leaderboard.map((p) => [p.rank, p.nickname, p.score, p.correct, p.answered, data.game.questionCount])];
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="quizlive-game-${game.id}.csv"`);
  res.send(`\uFEFF${lines.map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`);
}

/** Games the user hosted or played (most recent first) + totals. */
async function history(req, res) {
  const hosted = await Game.findAll({ where: { hostId: req.user.id }, include: [{ model: Player, as: 'players', attributes: ['id'] }], order: [['createdAt', 'DESC']], limit: 100 });
  const played = await Player.findAll({ where: { userId: req.user.id }, include: [{ model: Game, required: true }], order: [['createdAt', 'DESC']], limit: 100 });
  const items = [
    ...hosted.map((g) => ({ gameId: g.id, role: 'host', quizTitle: g.quizTitle, status: g.status, playedAt: g.startedAt || g.createdAt, players: g.players.length, questionCount: g.snapshot.length })),
    ...played.map((p) => ({ gameId: p.gameId, role: 'player', quizTitle: p.Game.quizTitle, status: p.Game.status, playedAt: p.Game.startedAt || p.Game.createdAt, score: p.score, rank: p.rank, correct: p.correctCount, questionCount: p.Game.snapshot.length })),
  ].sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt));

  const finished = played.filter((p) => p.Game.status === 'finished');
  const totals = {
    hosted: hosted.length,
    played: played.length,
    wins: finished.filter((p) => p.rank === 1).length,
    totalScore: finished.reduce((s, p) => s + p.score, 0),
    bestScore: finished.reduce((m, p) => Math.max(m, p.score), 0),
  };
  res.json({ items, totals });
}

module.exports = { create, publicInfo, results, exportCsv, history };
