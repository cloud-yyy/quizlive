/* Creates a demo author and several published quizzes through the REST API.
 *   node scripts/seed-demo.mjs [apiBase]      (default: http://localhost:4000)
 * Safe to re-run: existing demo quizzes are skipped. */
const API = process.argv[2] || process.env.API_URL || 'http://localhost:4000';
const AUTHOR = { email: 'demo@quizlive.local', password: 'Demo#12345', nickname: 'Demo Author' };

const CREDENTIALS = { email: AUTHOR.email, password: AUTHOR.password };

const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, data };
};

const single = (text, correct, wrong, extra = {}) => ({ text, type: 'single', timeLimitSec: 15, points: 1000, options: [{ text: correct, isCorrect: true }, ...wrong.map((t) => ({ text: t }))], ...extra });
const multi = (text, correct, wrong) => ({ text, type: 'multiple', timeLimitSec: 20, points: 1000, options: [...correct.map((t) => ({ text: t, isCorrect: true })), ...wrong.map((t) => ({ text: t }))] });
const tf = (text, answer) => ({ text, type: 'truefalse', timeLimitSec: 10, points: 500, options: [{ text: 'Верно', isCorrect: answer }, { text: 'Неверно', isCorrect: !answer }] });

const QUIZZES = [
  {
    title: 'Столицы мира', category: 'geography', difficulty: 'easy', description: 'Разминка: столицы европейских и не только стран',
    questions: [
      single('Столица Беларуси?', 'Минск', ['Вильнюс', 'Варшава', 'Киев']),
      single('Столица Японии?', 'Токио', ['Киото', 'Осака', 'Сеул']),
      single('Столица Австралии?', 'Канберра', ['Сидней', 'Мельбурн', 'Перт']),
      tf('Столица Канады — Торонто', false),
      multi('Какие города являются столицами?', ['Париж', 'Рим'], ['Милан', 'Марсель']),
    ],
  },
  {
    title: 'Основы JavaScript', category: 'programming', difficulty: 'medium', description: 'Типы, функции, асинхронность',
    questions: [
      single('Что вернёт typeof null?', '"object"', ['"null"', '"undefined"', '"number"']),
      single('Какой метод добавляет элемент в конец массива?', 'push', ['pop', 'shift', 'unshift']),
      multi('Что из этого — примитивные типы?', ['string', 'number', 'boolean'], ['object', 'array']),
      tf('`const` запрещает изменять содержимое объекта', false),
      single('Чему равно 0.1 + 0.2 === 0.3 ?', 'false', ['true', 'undefined', 'Ошибка']),
      single('Что делает Promise.all?', 'Ждёт выполнения всех промисов', ['Возвращает первый выполненный', 'Отменяет промисы', 'Запускает промисы по очереди']),
    ],
  },
  {
    title: 'Космос: проверь себя', category: 'science', difficulty: 'hard', description: 'Планеты, звёзды и немного истории космонавтики',
    questions: [
      single('Кто первым полетел в космос?', 'Юрий Гагарин', ['Нил Армстронг', 'Герман Титов', 'Алексей Леонов'], { timeLimitSec: 20 }),
      single('Какая планета самая большая в Солнечной системе?', 'Юпитер', ['Сатурн', 'Нептун', 'Земля']),
      multi('Какие из планет — газовые гиганты?', ['Юпитер', 'Сатурн'], ['Марс', 'Меркурий']),
      tf('Солнце — это звезда', true),
      single('Сколько планет в Солнечной системе?', '8', ['7', '9', '10']),
    ],
  },
  {
    title: 'Быстрая викторина на 3 вопроса', category: 'fun', difficulty: 'easy', description: 'Короткий квиз, чтобы быстро проверить игру целиком',
    questions: [
      single('2 + 2 = ?', '4', ['3', '5', '22'], { timeLimitSec: 10 }),
      tf('Вода кипит при 100 °C на уровне моря', true),
      single('Какого цвета небо в ясный день?', 'Голубого', ['Зелёного', 'Красного', 'Чёрного'], { timeLimitSec: 10 }),
    ],
  },
];

async function main() {
  let session = await call('POST', '/auth/login', { body: CREDENTIALS });
  if (session.status !== 200) {
    const reg = await call('POST', '/auth/register', { body: AUTHOR });
    if (reg.status !== 201) throw new Error(`register failed: ${JSON.stringify(reg.data)}`);
    session = await call('POST', '/auth/login', { body: CREDENTIALS });
  }
  const token = session.data.accessToken;

  const mine = await call('GET', '/quizzes?mine=true&limit=100', { token });
  if (mine.status !== 200) throw new Error(`cannot list quizzes: ${mine.status} ${JSON.stringify(mine.data)}`);
  const existing = mine.data.items.map((q) => q.title);
  for (const { questions, ...quiz } of QUIZZES) {
    if (existing.includes(quiz.title)) { console.log(`skip   ${quiz.title} (already exists)`); continue; }
    const created = await call('POST', '/quizzes', { token, body: quiz });
    if (created.status !== 201) throw new Error(`quiz failed: ${JSON.stringify(created.data)}`);
    const id = created.data.quiz.id;
    for (const q of questions) {
      const r = await call('POST', `/quizzes/${id}/questions`, { token, body: q });
      if (r.status !== 201) throw new Error(`question failed: ${JSON.stringify(r.data)}`);
    }
    const pub = await call('PUT', `/quizzes/${id}`, { token, body: { status: 'published' } });
    if (pub.status !== 200) throw new Error(`publish failed: ${JSON.stringify(pub.data)}`);
    console.log(`create ${quiz.title} (${questions.length} вопросов)`);
  }
  console.log(`\nГотово. Автор: ${AUTHOR.email} / ${AUTHOR.password}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
