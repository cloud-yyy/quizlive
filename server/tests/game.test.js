const request = require('supertest');
const { app, resetDb, sequelize, createUser, login } = require('./helpers');
const { startServer, stopServer, Client, publishedQuiz, createGame, actor } = require('./gameHelpers');
const { Game, Player, PlayerAnswer } = require('../src/models');

let srv;
const clients = [];
const mk = async (token) => {
  const c = await new Client(srv.url, token).ready();
  clients.push(c);
  return c;
};

beforeAll(async () => {
  await resetDb();
  srv = await startServer();
});
afterEach(() => {
  clients.splice(0).forEach((c) => c.close());
});
afterAll(async () => {
  await stopServer(srv.server);
  await sequelize.close();
});

describe('REST: creating and inspecting games', () => {
  it('requires authentication and a runnable quiz', async () => {
    const owner = await actor();
    const other = await actor();
    expect((await request(app).post('/games').send({ quizId: 1 })).status).toBe(401);

    const draft = (await request(app).post('/quizzes').set('Authorization', owner.bearer).send({ title: 'Just a draft' })).body.quiz;
    expect((await createGame(owner, draft.id)).status).toBe(400); // owner, but no questions
    expect((await createGame(other, draft.id)).status).toBe(404); // invisible to others

    const quiz = await publishedQuiz(owner);
    const res = await createGame(other, quiz.id); // anyone may host a published public quiz
    expect(res.status).toBe(201);
    expect(res.body.game.pin).toMatch(/^\d{6}$/);
    expect((await request(app).post('/games').set('Authorization', owner.bearer).send({ quizId: 'x' })).status).toBe(400);
  });

  it('GET /games/pin/:pin exposes only public lobby info', async () => {
    const host = await actor();
    const quiz = await publishedQuiz(host);
    const { pin } = (await createGame(host, quiz.id)).body.game;
    const res = await request(app).get(`/games/pin/${pin}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ pin, status: 'lobby', quizTitle: 'Game test quiz', playerCount: 0 });
    expect((await request(app).get('/games/pin/000000')).status).toBe(404);
    expect((await request(app).get('/games/pin/abc')).status).toBe(400);
  });
});

describe('real-time game flow (Socket.IO)', () => {
  it('plays a full game: lobby → questions → scores → results, CSV and history', async () => {
    const host = await actor();
    const quiz = await publishedQuiz(host);
    const created = (await createGame(host, quiz.id)).body.game;

    const h = await mk(host.token);
    const joined = await h.emit('host:join', { gameId: created.id });
    expect(joined.ok).toBe(true);
    expect(joined.snapshot.state).toBe('lobby');

    // a registered player (account) and two guests
    const ana = await actor();
    const a = await mk(ana.token);
    const b = await mk();
    const c = await mk();
    const ja = await a.emit('player:join', { pin: created.pin, nickname: 'Ana' });
    const jb = await b.emit('player:join', { pin: created.pin, nickname: 'Bob' });
    const jc = await c.emit('player:join', { pin: created.pin, nickname: 'Cy' });
    expect([ja.ok, jb.ok, jc.ok]).toEqual([true, true, true]);
    expect(jc.playerToken).toBeTruthy();
    const lobby = await h.wait('lobby:update', (p) => p.players.length === 3);
    expect(lobby.players.map((p) => p.nickname).sort()).toEqual(['Ana', 'Bob', 'Cy']);

    // only the host can start
    expect((await a.emit('game:start', {})).ok).toBe(false);
    expect((await h.emit('game:start', {})).ok).toBe(true);

    // ---- question 1 (single choice)
    const qs1 = await a.wait('question:start');
    expect(qs1.index).toBe(0);
    expect(qs1.total).toBe(2);
    expect(JSON.stringify(qs1.question)).not.toContain('isCorrect'); // answers never leak
    const opts = Object.fromEntries(qs1.question.options.map((o) => [o.text, o.id]));

    expect((await a.emit('answer:submit', { questionId: qs1.question.id, optionIds: [opts['4']] })).ok).toBe(true);
    expect((await a.emit('answer:submit', { questionId: qs1.question.id, optionIds: [opts['4']] })).code).toBe('already_answered');
    expect((await b.emit('answer:submit', { questionId: qs1.question.id, optionIds: [opts['5']] })).ok).toBe(true);
    expect((await h.emit('answer:submit', { questionId: qs1.question.id, optionIds: [opts['5']] })).ok).toBe(false); // host is not a player
    // Cy does not answer -> the question ends by timeout

    const end1 = await h.wait('question:end');
    expect(end1.correctOptionIds).toEqual([opts['4']]);
    expect(end1.distribution[opts['4']]).toBe(1);
    expect(end1.distribution[opts['5']]).toBe(1);
    expect(end1.answered).toBe(2);
    const ra = await a.wait('answer:result');
    const rb = await b.wait('answer:result');
    const rc = await c.wait('answer:result');
    expect(ra.isCorrect).toBe(true);
    expect(ra.points).toBeGreaterThan(500);
    expect(ra.rank).toBe(1);
    expect(rb).toMatchObject({ isCorrect: false, points: 0, answered: true });
    expect(rc).toMatchObject({ answered: false, points: 0 });
    expect((await a.emit('answer:submit', { questionId: qs1.question.id, optionIds: [opts['4']] })).ok).toBe(false); // question closed

    // ---- question 2 (multiple choice) – everybody answers, so it ends early
    expect((await h.emit('question:next', {})).ok).toBe(true);
    const qs2 = await b.wait('question:start', (p) => p.index === 1);
    const o2 = Object.fromEntries(qs2.question.options.map((o) => [o.text, o.id]));
    expect((await a.emit('answer:submit', { questionId: qs2.question.id, optionIds: [o2['2']] })).ok).toBe(true); // partial -> wrong
    expect((await b.emit('answer:submit', { questionId: qs2.question.id, optionIds: [o2['2'], o2['3']] })).ok).toBe(true);
    expect((await c.emit('answer:submit', { questionId: qs2.question.id, optionIds: [999999] })).code).toBe('invalid_answer');
    expect((await c.emit('answer:submit', { questionId: qs2.question.id, optionIds: [o2['3'], o2['2']] })).ok).toBe(true);
    const end2 = await h.wait('question:end');
    expect(end2.isLast).toBe(true);
    expect(end2.leaderboard).toHaveLength(3);
    expect(end2.leaderboard.map((p) => p.score)).toEqual([...end2.leaderboard.map((p) => p.score)].sort((x, y) => y - x));

    // ---- finish
    expect((await h.emit('question:next', {})).ok).toBe(true);
    const fin = await a.wait('game:finished');
    expect(fin.leaderboard).toHaveLength(3);
    expect(fin.leaderboard[0].rank).toBe(1);
    const byNick = Object.fromEntries(fin.leaderboard.map((p) => [p.nickname, p]));
    expect(byNick.Bob.score).toBeGreaterThan(0);
    expect(byNick.Cy.correct).toBe(1);
    expect(byNick.Ana.correct).toBe(1);

    // ---- persistence
    await new Promise((r) => setTimeout(r, 300));
    const game = await Game.findByPk(created.id);
    expect(game.status).toBe('finished');
    expect(game.finishedAt).toBeTruthy();
    const players = await Player.findAll({ where: { gameId: created.id } });
    expect(players).toHaveLength(3);
    expect(await PlayerAnswer.count({ where: { playerId: players.map((p) => p.id) } })).toBe(5); // Cy skipped q1

    // ---- results API (host only), CSV, history
    const res = await request(app).get(`/games/${created.id}/results`).set('Authorization', host.bearer);
    expect(res.status).toBe(200);
    expect(res.body.leaderboard).toHaveLength(3);
    expect(res.body.leaderboard[0].rank).toBe(1);
    expect(res.body.questions).toHaveLength(2);
    expect(res.body.questions[0]).toMatchObject({ text: '2 + 2 = ?', answered: 2, correct: 1, percentCorrect: 33, correctAnswers: ['4'] });
    expect((await request(app).get(`/games/${created.id}/results`).set('Authorization', ana.bearer)).status).toBe(403);
    expect((await request(app).get(`/games/${created.id}/results`)).status).toBe(401);

    const csv = await request(app).get(`/games/${created.id}/export.csv`).set('Authorization', host.bearer);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.headers['content-disposition']).toMatch(/attachment/);
    expect(csv.text).toContain('Rank,Nickname,Score');
    expect(csv.text).toContain('Ana');

    const hostHist = await request(app).get('/me/history').set('Authorization', host.bearer);
    expect(hostHist.body.totals.hosted).toBeGreaterThanOrEqual(1);
    expect(hostHist.body.items.find((i) => i.gameId === created.id)).toMatchObject({ role: 'host', players: 3 });
    const anaHist = await request(app).get('/me/history').set('Authorization', ana.bearer);
    expect(anaHist.body.items[0]).toMatchObject({ gameId: created.id, role: 'player' });
    expect(anaHist.body.totals.played).toBe(1);
    expect((await request(app).get('/me/history')).status).toBe(401);
  });

  it('rejects bad joins: unknown pin, invalid/duplicate nickname, late join', async () => {
    const host = await actor();
    const quiz = await publishedQuiz(host);
    const g = (await createGame(host, quiz.id)).body.game;
    const h = await mk(host.token);
    await h.emit('host:join', { gameId: g.id });

    const p1 = await mk();
    expect((await p1.emit('player:join', { pin: '123456', nickname: 'X1' })).code).toBe('not_found');
    expect((await p1.emit('player:join', { pin: g.pin, nickname: '<b>' })).code).toBe('invalid_nickname');
    expect((await p1.emit('player:join', { pin: g.pin, nickname: 'a' })).code).toBe('invalid_nickname');
    expect((await p1.emit('player:join', { pin: g.pin, nickname: 'Sam' })).ok).toBe(true);
    const p2 = await mk();
    expect((await p2.emit('player:join', { pin: g.pin, nickname: 'sam' })).code).toBe('nickname_taken');

    expect((await h.emit('game:start', {})).ok).toBe(true);
    const p3 = await mk();
    expect((await p3.emit('player:join', { pin: g.pin, nickname: 'Late' })).code).toBe('game_started');
  });

  it('cannot start without players; only the owner may host; foreign sockets cannot control the game', async () => {
    const host = await actor();
    const intruder = await actor();
    const quiz = await publishedQuiz(host);
    const g = (await createGame(host, quiz.id)).body.game;

    const guest = await mk();
    expect((await guest.emit('host:join', { gameId: g.id })).code).toBe('unauthorized');
    const evil = await mk(intruder.token);
    expect((await evil.emit('host:join', { gameId: g.id })).code).toBe('forbidden');
    expect((await evil.emit('game:start', {})).ok).toBe(false);

    const h = await mk(host.token);
    await h.emit('host:join', { gameId: g.id });
    expect((await h.emit('game:start', {})).code).toBe('no_players');
  });

  it('lets a player reconnect mid-question with the stored token and keeps their answer', async () => {
    const host = await actor();
    const quiz = await publishedQuiz(host);
    const g = (await createGame(host, quiz.id)).body.game;
    const h = await mk(host.token);
    await h.emit('host:join', { gameId: g.id });
    const p = await mk();
    const p2 = await mk();
    const { playerToken } = await p.emit('player:join', { pin: g.pin, nickname: 'Rec' });
    await p2.emit('player:join', { pin: g.pin, nickname: 'Other' });
    await h.emit('game:start', {});
    const qs = await p.wait('question:start');
    await p.emit('answer:submit', { questionId: qs.question.id, optionIds: [qs.question.options[0].id] });
    p.close();

    const again = await mk();
    const re = await again.emit('player:join', { pin: g.pin, playerToken });
    expect(re.ok).toBe(true);
    expect(re.snapshot.state).toBe('question');
    expect(re.snapshot.answered).toBe(true);
    expect(re.snapshot.you.nickname).toBe('Rec');
    expect(re.snapshot.remainingMs).toBeGreaterThan(0);
    expect(JSON.stringify(re.snapshot)).not.toContain('isCorrect');
  });

  it('host can end a question early, kick players in the lobby and finish the game', async () => {
    const host = await actor();
    const quiz = await publishedQuiz(host);
    const g = (await createGame(host, quiz.id)).body.game;
    const h = await mk(host.token);
    await h.emit('host:join', { gameId: g.id });
    const p1 = await mk();
    const p2 = await mk();
    await p1.emit('player:join', { pin: g.pin, nickname: 'Stay' });
    const j2 = await p2.emit('player:join', { pin: g.pin, nickname: 'Gone' });
    const lobby = await h.wait('lobby:update', (x) => x.players.length === 2);
    const gone = lobby.players.find((p) => p.nickname === 'Gone');
    expect((await h.emit('player:kick', { playerId: gone.id })).ok).toBe(true);
    await p2.wait('player:kicked');
    expect(j2.ok).toBe(true);
    expect((await h.wait('lobby:update', (x) => x.players.length === 1)).players[0].nickname).toBe('Stay');

    await h.emit('game:start', {});
    await p1.wait('question:start');
    expect((await h.emit('player:kick', { playerId: gone.id })).ok).toBe(false); // lobby only
    expect((await h.emit('question:end', {})).ok).toBe(true);
    await p1.wait('question:end');
    expect((await h.emit('game:finish', {})).ok).toBe(true);
    const fin = await p1.wait('game:finished');
    expect(fin.leaderboard).toHaveLength(1);
    expect((await Game.findByPk(g.id)).status).toBe('finished');
  });
});
