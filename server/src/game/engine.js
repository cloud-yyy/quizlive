const crypto = require('crypto');
const { Server } = require('socket.io');
const config = require('../config');
const { sequelize, Game, Player, PlayerAnswer, Quiz, Question, Option } = require('../models');
const { verifyAccess } = require('../utils/tokens');
const { logger, security } = require('../utils/logger');
const { AppError, notFound } = require('../utils/AppError');
const { scoreAnswer, isCorrectSelection, rankPlayers } = require('./scoring');
const { User } = require('../models');

const NICK_RE = /^[\p{L}\p{N} _.\-]{2,20}$/u;
const GRACE_MS = 400; // network latency tolerance when validating late answers
const IDLE_CLEANUP_MS = 3 * 60 * 60 * 1000;

const scale = (ms) => ms * config.game.timeScale;

/**
 * Real-time game engine. The server is the single source of truth:
 * it owns the timers, validates answers and computes the scores.
 * Active games live in memory; results are persisted to PostgreSQL.
 */
class GameEngine {
  constructor() {
    this.io = null;
    this.byPin = new Map();
    this.byId = new Map();
    this.cleanupTimer = null;
  }

  /** Attach Socket.IO to an HTTP server. */
  attach(httpServer) {
    this.io = new Server(httpServer, {
      cors: { origin: config.corsOrigins, credentials: true },
      serveClient: false,
      maxHttpBufferSize: 1e5,
    });
    this.io.use(async (socket, next) => {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (!token) return next();
      try {
        const payload = verifyAccess(token);
        const user = await User.findByPk(payload.id);
        if (user && !user.isBlocked) socket.data.user = { id: user.id, role: user.role, nickname: user.nickname };
      } catch (e) {
        /* invalid token -> anonymous (guest) socket */
      }
      return next();
    });
    this.io.on('connection', (socket) => this.onConnection(socket));
    this.cleanupTimer = setInterval(() => this.cleanup(), 10 * 60 * 1000);
    this.cleanupTimer.unref();
    return this.io;
  }

  async close() {
    clearInterval(this.cleanupTimer);
    for (const rt of this.byId.values()) clearTimeout(rt.timer);
    this.byId.clear();
    this.byPin.clear();
    if (this.io) await new Promise((resolve) => this.io.close(resolve));
    this.io = null;
  }

  /** Games left unfinished by a previous process can never continue. */
  async abortStaleGames() {
    const [count] = await Game.update({ status: 'aborted', finishedAt: new Date() }, { where: { status: ['lobby', 'running'] } });
    if (count) logger.info('stale games aborted', { count });
  }

  cleanup() {
    const now = Date.now();
    for (const rt of this.byId.values()) {
      if (now - rt.lastActivity > IDLE_CLEANUP_MS) this.dispose(rt, 'aborted');
    }
  }

  dispose(rt, status) {
    clearTimeout(rt.timer);
    if (status === 'aborted' && rt.state !== 'finished') Game.update({ status: 'aborted', finishedAt: new Date() }, { where: { id: rt.id } }).catch(() => {});
    this.byId.delete(rt.id);
    this.byPin.delete(rt.pin);
  }

  // ---------------------------------------------------------------- creation

  async generatePin() {
    for (let i = 0; i < 50; i += 1) {
      const pin = String(crypto.randomInt(100000, 1000000));
      if (!this.byPin.has(pin)) return pin;
    }
    throw new AppError(503, 'no_free_pin', 'Could not allocate a game PIN, try again');
  }

  /** Creates a game for a quiz the host is allowed to run. Returns the DB game + pin. */
  async createGame({ quizId, host }) {
    const quiz = await Quiz.findByPk(quizId, {
      include: [{ model: Question, as: 'questions', include: [{ model: Option, as: 'options' }] }],
      order: [[{ model: Question, as: 'questions' }, 'position', 'ASC'], [{ model: Question, as: 'questions' }, 'id', 'ASC'], [{ model: Question, as: 'questions' }, { model: Option, as: 'options' }, 'position', 'ASC']],
    });
    const isOwner = quiz && quiz.ownerId === host.id;
    const runnable = quiz && ((quiz.status === 'published' && quiz.isPublic) || isOwner);
    if (!runnable) throw notFound('Quiz not found');
    if (!isOwner && quiz.status !== 'published') throw notFound('Quiz not found');
    if (!quiz.questions.length) throw new AppError(400, 'quiz_empty', 'The quiz has no questions');

    const questions = quiz.questions.map((q) => ({
      id: q.id,
      text: q.text,
      type: q.type,
      timeLimitSec: q.timeLimitSec,
      points: q.points,
      options: q.options.map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect })),
    }));
    const pin = await this.generatePin();
    const game = await Game.create({ pin, quizTitle: quiz.title, quizId: quiz.id, hostId: host.id, snapshot: questions });
    const rt = {
      id: game.id,
      pin,
      quizId: quiz.id,
      quizTitle: quiz.title,
      hostId: host.id,
      questions,
      state: 'lobby', // lobby | question | reveal | finished
      index: -1,
      players: new Map(),
      tokens: new Map(),
      current: null,
      timer: null,
      lastActivity: Date.now(),
      lastEnd: null,
    };
    this.byId.set(game.id, rt);
    this.byPin.set(pin, rt);
    logger.info('game created', { gameId: game.id, pin, hostId: host.id });
    return { game, rt };
  }

  publicInfo(pin) {
    const rt = this.byPin.get(String(pin));
    if (!rt || rt.state === 'finished') return null;
    return { pin: rt.pin, status: rt.state === 'lobby' ? 'lobby' : 'running', quizTitle: rt.quizTitle, playerCount: rt.players.size };
  }

  // ---------------------------------------------------------------- helpers

  room(rt) { return `game:${rt.pin}`; }
  hostRoom(rt) { return `host:${rt.pin}`; }
  touch(rt) { rt.lastActivity = Date.now(); }

  playerList(rt) {
    return [...rt.players.values()].map((p) => ({ id: p.id, nickname: p.nickname, connected: p.connected }));
  }

  leaderboard(rt) {
    return rankPlayers([...rt.players.values()].map((p) => ({ id: p.id, nickname: p.nickname, score: p.score, correct: p.correct })));
  }

  publicQuestion(rt) {
    const q = rt.current.question;
    return { id: q.id, text: q.text, type: q.type, timeLimitSec: q.timeLimitSec, points: q.points, options: q.options.map((o) => ({ id: o.id, text: o.text })) };
  }

  remainingMs(rt) {
    if (!rt.current) return 0;
    return Math.max(0, rt.current.durationMs - (Date.now() - rt.current.startedAt));
  }

  connectedCount(rt) { return [...rt.players.values()].filter((p) => p.connected).length; }

  /** Full state used when someone (re)connects. */
  snapshotFor(rt, role, player) {
    const base = {
      pin: rt.pin,
      gameId: rt.id,
      quizTitle: rt.quizTitle,
      state: rt.state,
      total: rt.questions.length,
      index: rt.index,
      players: this.playerList(rt),
    };
    if (rt.state === 'question') {
      base.question = this.publicQuestion(rt);
      base.remainingMs = this.remainingMs(rt);
      base.durationMs = rt.current.durationMs;
      base.answeredCount = rt.current.answers.size;
      if (player) base.answered = rt.current.answers.has(player.id);
    }
    if (rt.state === 'reveal' && rt.lastEnd) base.reveal = rt.lastEnd.public;
    if (rt.state === 'finished') base.leaderboard = this.leaderboard(rt);
    if (player) {
      const lb = this.leaderboard(rt).find((x) => x.id === player.id);
      base.you = { id: player.id, nickname: player.nickname, score: player.score, rank: lb ? lb.rank : null };
      if (rt.state === 'reveal' && player.lastResult) base.result = player.lastResult;
    }
    if (role === 'host') base.isHost = true;
    return base;
  }

  // ---------------------------------------------------------------- sockets

  onConnection(socket) {
    const guard = (handler) => async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        await handler(payload || {}, reply);
      } catch (err) {
        if (err instanceof AppError) return reply({ ok: false, error: err.message, code: err.code });
        logger.error('socket handler failed', { error: err.message, stack: err.stack });
        return reply({ ok: false, error: 'Internal error', code: 'internal_error' });
      }
      return undefined;
    };

    socket.on('host:join', guard((p, reply) => this.hostJoin(socket, p, reply)));
    socket.on('player:join', guard((p, reply) => this.playerJoin(socket, p, reply)));
    socket.on('game:start', guard((p, reply) => this.hostAction(socket, p, reply, (rt) => this.start(rt))));
    socket.on('question:end', guard((p, reply) => this.hostAction(socket, p, reply, (rt) => this.endQuestion(rt))));
    socket.on('question:next', guard((p, reply) => this.hostAction(socket, p, reply, (rt) => this.next(rt))));
    socket.on('game:finish', guard((p, reply) => this.hostAction(socket, p, reply, (rt) => this.finish(rt))));
    socket.on('player:kick', guard((p, reply) => this.hostAction(socket, p, reply, (rt) => this.kick(rt, p.playerId))));
    socket.on('answer:submit', guard((p, reply) => this.submitAnswer(socket, p, reply)));
    socket.on('disconnect', () => this.onDisconnect(socket));
  }

  badRequest(message, code = 'bad_request') {
    return new AppError(400, code, message);
  }

  hostRuntime(socket) {
    const rt = this.byId.get(socket.data.gameId);
    if (!rt || socket.data.role !== 'host') throw this.badRequest('Not a host of an active game', 'not_host');
    return rt;
  }

  async hostJoin(socket, { gameId }, reply) {
    const user = socket.data.user;
    if (!user) throw new AppError(401, 'unauthorized', 'Sign in to host a game');
    const rt = this.byId.get(Number(gameId));
    if (!rt) throw new AppError(404, 'not_found', 'Game not found or already finished');
    if (rt.hostId !== user.id) {
      security('socket_foreign_host_attempt', null, { userId: user.id, gameId: rt.id });
      throw new AppError(403, 'forbidden', 'This is not your game');
    }
    socket.data.role = 'host';
    socket.data.gameId = rt.id;
    socket.join([this.room(rt), this.hostRoom(rt)]);
    this.touch(rt);
    reply({ ok: true, snapshot: this.snapshotFor(rt, 'host') });
  }

  async playerJoin(socket, { pin, nickname, playerToken }, reply) {
    const rt = this.byPin.get(String(pin || '').trim());
    if (!rt || rt.state === 'finished') throw new AppError(404, 'not_found', 'Игра с таким PIN не найдена');

    let player = playerToken ? rt.players.get(rt.tokens.get(playerToken)) : null;
    if (!player) {
      if (rt.state !== 'lobby') throw this.badRequest('Игра уже началась', 'game_started');
      const nick = String(nickname || '').trim();
      if (!NICK_RE.test(nick)) throw this.badRequest('Никнейм: 2–20 символов (буквы, цифры, пробел, _ . -)', 'invalid_nickname');
      if ([...rt.players.values()].some((p) => p.nickname.toLowerCase() === nick.toLowerCase())) throw this.badRequest('Этот никнейм уже занят', 'nickname_taken');
      if (rt.players.size >= config.game.maxPlayers) throw this.badRequest('В игре нет свободных мест', 'game_full');
      const row = await Player.create({ gameId: rt.id, nickname: nick, userId: socket.data.user ? socket.data.user.id : null });
      player = { id: row.id, nickname: nick, userId: row.userId, token: crypto.randomBytes(16).toString('hex'), socketId: null, score: 0, correct: 0, connected: true, lastResult: null };
      rt.players.set(player.id, player);
      rt.tokens.set(player.token, player.id);
    }
    if (player.socketId && player.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(player.socketId);
      if (old) { old.data.gameId = null; old.disconnect(true); } // the same player opened a second tab
    }
    player.socketId = socket.id;
    player.connected = true;
    socket.data.role = 'player';
    socket.data.gameId = rt.id;
    socket.data.playerId = player.id;
    socket.join(this.room(rt));
    this.touch(rt);
    this.io.to(this.hostRoom(rt)).emit('lobby:update', { players: this.playerList(rt) });
    reply({ ok: true, playerToken: player.token, snapshot: this.snapshotFor(rt, 'player', player) });
  }

  onDisconnect(socket) {
    const rt = this.byId.get(socket.data.gameId);
    if (!rt) return;
    if (socket.data.role === 'player') {
      const player = rt.players.get(socket.data.playerId);
      if (player && player.socketId === socket.id) {
        player.connected = false;
        this.io.to(this.hostRoom(rt)).emit('lobby:update', { players: this.playerList(rt) });
        this.maybeEndEarly(rt);
      }
    }
  }

  hostAction(socket, payload, reply, fn) {
    const rt = this.hostRuntime(socket);
    this.touch(rt);
    return Promise.resolve(fn(rt)).then(() => reply({ ok: true }));
  }

  // ---------------------------------------------------------------- game flow

  async start(rt) {
    if (rt.state !== 'lobby') throw this.badRequest('Game already started');
    if (!rt.players.size) throw this.badRequest('Нужен хотя бы один игрок', 'no_players');
    await Game.update({ status: 'running', startedAt: new Date() }, { where: { id: rt.id } });
    await this.startQuestion(rt);
  }

  async next(rt) {
    if (rt.state !== 'reveal') throw this.badRequest('Next question is available after the results of the current one');
    await this.startQuestion(rt);
  }

  async startQuestion(rt) {
    rt.index += 1;
    if (rt.index >= rt.questions.length) return this.finish(rt);
    const question = rt.questions[rt.index];
    rt.current = {
      question,
      startedAt: Date.now(),
      durationMs: scale(question.timeLimitSec * 1000),
      answers: new Map(),
    };
    rt.state = 'question';
    for (const p of rt.players.values()) p.lastResult = null;
    clearTimeout(rt.timer);
    rt.timer = setTimeout(() => this.endQuestion(rt).catch((e) => logger.error('endQuestion failed', { error: e.message })), rt.current.durationMs + GRACE_MS);
    this.io.to(this.room(rt)).emit('question:start', {
      index: rt.index,
      total: rt.questions.length,
      question: this.publicQuestion(rt),
      durationMs: rt.current.durationMs,
      remainingMs: rt.current.durationMs,
    });
    return undefined;
  }

  async submitAnswer(socket, { questionId, optionIds }, reply) {
    const rt = this.byId.get(socket.data.gameId);
    const player = rt && socket.data.role === 'player' ? rt.players.get(socket.data.playerId) : null;
    if (!rt || !player) throw this.badRequest('You are not a player of an active game', 'not_player');
    if (rt.state !== 'question') throw this.badRequest('Сейчас нет активного вопроса', 'no_active_question');
    const { question, startedAt, durationMs, answers } = rt.current;
    if (Number(questionId) !== question.id) throw this.badRequest('Этот вопрос уже закрыт', 'stale_question');
    if (answers.has(player.id)) throw this.badRequest('Ответ уже принят', 'already_answered');
    const timeMs = Date.now() - startedAt;
    if (timeMs > durationMs + GRACE_MS) throw this.badRequest('Время вышло', 'too_late');
    if (!Array.isArray(optionIds) || !optionIds.length || optionIds.length > question.options.length) throw this.badRequest('Выберите вариант ответа', 'invalid_answer');
    const ids = optionIds.map(Number);
    const valid = new Set(question.options.map((o) => o.id));
    if (ids.some((id) => !valid.has(id)) || new Set(ids).size !== ids.length) throw this.badRequest('Недопустимые варианты ответа', 'invalid_answer');
    if (question.type !== 'multiple' && ids.length !== 1) throw this.badRequest('Выберите один вариант', 'invalid_answer');

    answers.set(player.id, { optionIds: ids, timeMs });
    this.touch(rt);
    this.io.to(this.hostRoom(rt)).emit('answer:count', { answered: answers.size, total: this.connectedCount(rt) });
    reply({ ok: true });
    this.maybeEndEarly(rt);
  }

  maybeEndEarly(rt) {
    if (rt.state !== 'question') return;
    const connected = [...rt.players.values()].filter((p) => p.connected);
    if (connected.length && connected.every((p) => rt.current.answers.has(p.id))) {
      this.endQuestion(rt).catch((e) => logger.error('endQuestion failed', { error: e.message }));
    }
  }

  async endQuestion(rt) {
    if (rt.state !== 'question') return;
    rt.state = 'reveal'; // synchronous flip prevents double execution
    clearTimeout(rt.timer);
    const { question, durationMs, answers } = rt.current;
    const correctOptionIds = question.options.filter((o) => o.isCorrect).map((o) => o.id);
    const distribution = Object.fromEntries(question.options.map((o) => [o.id, 0]));
    const rows = [];

    for (const p of rt.players.values()) {
      const a = answers.get(p.id);
      let isCorrect = false;
      let points = 0;
      if (a) {
        for (const id of a.optionIds) distribution[id] += 1;
        isCorrect = isCorrectSelection(question, a.optionIds);
        if (isCorrect) {
          points = scoreAnswer(question.points, a.timeMs, durationMs);
          p.score += points;
          p.correct += 1;
        }
        rows.push({ playerId: p.id, questionId: question.id, selectedOptionIds: a.optionIds, isCorrect, timeMs: a.timeMs, points });
      }
      p.lastResult = { answered: !!a, isCorrect, points, selectedOptionIds: a ? a.optionIds : [] };
    }

    const board = this.leaderboard(rt);
    const rankOf = new Map(board.map((r) => [r.id, r.rank]));
    const isLast = rt.index >= rt.questions.length - 1;
    const publicEnd = {
      questionId: question.id,
      correctOptionIds,
      distribution,
      leaderboard: board.slice(0, 5),
      answered: answers.size,
      players: rt.players.size,
      isLast,
    };
    rt.lastEnd = { public: publicEnd };
    this.io.to(this.room(rt)).emit('question:end', publicEnd);
    for (const p of rt.players.values()) {
      if (p.socketId) {
        this.io.to(p.socketId).emit('answer:result', { ...p.lastResult, score: p.score, rank: rankOf.get(p.id), correctOptionIds });
      }
    }
    this.io.to(this.hostRoom(rt)).emit('leaderboard:update', { leaderboard: board });

    try {
      await sequelize.transaction(async (transaction) => {
        if (rows.length) await PlayerAnswer.bulkCreate(rows, { transaction });
        for (const p of rt.players.values()) await Player.update({ score: p.score, correctCount: p.correct }, { where: { id: p.id }, transaction });
      });
    } catch (e) {
      logger.error('failed to persist answers', { gameId: rt.id, error: e.message });
    }
  }

  async finish(rt) {
    if (rt.state === 'finished') return;
    if (rt.state === 'question') await this.endQuestion(rt);
    rt.state = 'finished';
    clearTimeout(rt.timer);
    const board = this.leaderboard(rt);
    this.io.to(this.room(rt)).emit('game:finished', { leaderboard: board, gameId: rt.id });
    try {
      await sequelize.transaction(async (transaction) => {
        for (const r of board) await Player.update({ rank: r.rank, score: r.score, correctCount: r.correct }, { where: { id: r.id }, transaction });
        await Game.update({ status: 'finished', finishedAt: new Date() }, { where: { id: rt.id }, transaction });
      });
    } catch (e) {
      logger.error('failed to persist game result', { gameId: rt.id, error: e.message });
    }
    // keep the runtime for a while so reconnecting clients still get the final table
    rt.timer = setTimeout(() => this.dispose(rt, 'finished'), 30 * 60 * 1000);
    rt.timer.unref();
  }

  kick(rt, playerId) {
    if (rt.state !== 'lobby') throw this.badRequest('Players can be removed only in the lobby');
    const player = rt.players.get(Number(playerId));
    if (!player) throw this.badRequest('Player not found');
    rt.players.delete(player.id);
    rt.tokens.delete(player.token);
    Player.destroy({ where: { id: player.id } }).catch(() => {});
    if (player.socketId) {
      const s = this.io.sockets.sockets.get(player.socketId);
      if (s) { s.emit('player:kicked'); s.data.gameId = null; s.leave(this.room(rt)); }
    }
    this.io.to(this.hostRoom(rt)).emit('lobby:update', { players: this.playerList(rt) });
  }
}

module.exports = new GameEngine();
module.exports.GameEngine = GameEngine;
