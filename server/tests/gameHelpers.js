const http = require('http');
const { io: connect } = require('socket.io-client');
const { app, request, actor } = require('./helpers');
const engine = require('../src/game/engine');

async function startServer() {
  const server = http.createServer(app);
  engine.attach(server);
  await new Promise((resolve) => server.listen(0, resolve));
  return { server, url: `http://localhost:${server.address().port}` };
}

async function stopServer(server) {
  await engine.close();
  await new Promise((resolve) => server.close(resolve));
}

/** Socket wrapper that records every event so tests can await them without race conditions. */
class Client {
  constructor(url, token) {
    this.log = [];
    this.waiters = [];
    this.socket = connect(url, { auth: token ? { token } : {}, transports: ['websocket'], forceNew: true });
    this.socket.onAny((event, payload) => {
      this.log.push({ event, payload });
      this.waiters = this.waiters.filter((w) => !w.try());
    });
  }

  ready() {
    return new Promise((resolve, reject) => {
      if (this.socket.connected) return resolve(this);
      this.socket.once('connect', () => resolve(this));
      return this.socket.once('connect_error', reject);
    });
  }

  emit(event, payload) {
    return new Promise((resolve) => this.socket.emit(event, payload, resolve));
  }

  /** Resolves with the payload of the next not-yet-consumed `event` matching `pred`. */
  wait(event, pred = () => true, timeout = 4000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout waiting for "${event}"`)), timeout);
      const w = {
        try: () => {
          const i = this.log.findIndex((e) => e.event === event && pred(e.payload));
          if (i < 0) return false;
          const [{ payload }] = this.log.splice(i, 1);
          clearTimeout(timer);
          resolve(payload);
          return true;
        },
      };
      if (!w.try()) this.waiters.push(w);
    });
  }

  close() { this.socket.close(); }
}

const q = (text, options, extra = {}) => ({ text, type: 'single', timeLimitSec: 5, points: 1000, options, ...extra });
const QUESTIONS = [
  q('2 + 2 = ?', [{ text: '4', isCorrect: true }, { text: '5' }, { text: '22' }]),
  q('Pick the primes', [{ text: '2', isCorrect: true }, { text: '3', isCorrect: true }, { text: '4' }], { type: 'multiple' }),
];

/** Creates a published quiz for `owner` (an actor) via the REST API. */
async function publishedQuiz(owner, questions = QUESTIONS, title = 'Game test quiz') {
  const quiz = (await request(app).post('/quizzes').set('Authorization', owner.bearer).send({ title })).body.quiz;
  for (const qq of questions) {
    const r = await request(app).post(`/quizzes/${quiz.id}/questions`).set('Authorization', owner.bearer).send(qq);
    if (r.status !== 201) throw new Error(`question failed: ${JSON.stringify(r.body)}`);
  }
  await request(app).put(`/quizzes/${quiz.id}`).set('Authorization', owner.bearer).send({ status: 'published' });
  return quiz;
}

async function createGame(host, quizId) {
  const res = await request(app).post('/games').set('Authorization', host.bearer).send({ quizId });
  return res;
}

module.exports = { startServer, stopServer, Client, publishedQuiz, createGame, QUESTIONS, actor };
