const { test, expect } = require('@playwright/test');
const { apiRegister, apiPublishedQuiz, uiLogin, uniq } = require('./helpers');

const QUESTIONS = [
  { text: 'Сколько будет 2 + 2?', type: 'single', timeLimitSec: 20, points: 1000, options: [{ text: 'Четыре', isCorrect: true }, { text: 'Пять' }, { text: 'Двадцать два' }] },
  { text: 'Выберите простые числа', type: 'multiple', timeLimitSec: 20, points: 1000, options: [{ text: '2', isCorrect: true }, { text: '3', isCorrect: true }, { text: '4' }, { text: '6' }] },
];

async function newPlayer(browser, pin, nickname) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/join?pin=${pin}`);
  await page.getByLabel('Никнейм').fill(nickname);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Вы в игре!' })).toBeVisible();
  return { context, page };
}

async function startHosting(page, request, browser, quizOpts = {}) {
  const host = await apiRegister(request);
  const quiz = await apiPublishedQuiz(request, host.headers, { title: uniq('Игра '), questions: QUESTIONS, ...quizOpts });
  await uiLogin(page, { email: host.email });
  await expect(page.getByTestId('current-user')).toBeVisible();
  await page.goto(`/quizzes/${quiz.id}`);
  await page.getByRole('button', { name: '▶ Запустить игру' }).click();
  await expect(page).toHaveURL(/\/host\/\d+$/);
  const pin = await page.getByTestId('pin').innerText();
  expect(pin).toMatch(/^\d{6}$/);
  return { host, quiz, pin };
}

test.describe('Real-time game (host + players in separate browsers)', () => {
  test('full game: lobby, answering, reveal, leaderboard, results, CSV, history', async ({ page, request, browser }) => {
    const { pin } = await startHosting(page, request, browser);

    // Ana is a registered user, Bob is a guest
    const ana = await apiRegister(request, uniq('ana'));
    const ctxA = await browser.newContext();
    const pa = await ctxA.newPage();
    await uiLogin(pa, { email: ana.email });
    await expect(pa.getByTestId('current-user')).toBeVisible();
    await pa.goto(`/join?pin=${pin}`);
    await pa.getByRole('button', { name: 'Войти', exact: true }).click();
    await expect(pa.getByRole('heading', { name: 'Вы в игре!' })).toBeVisible();
    const bob = await newPlayer(browser, pin, 'Боб');
    const pb = bob.page;

    await expect(page.getByTestId('player-count')).toHaveText('Игроков: 2');
    await page.getByRole('button', { name: 'Начать игру' }).click();

    // ---- question 1
    await expect(pa.getByTestId('question-text')).toHaveText('Сколько будет 2 + 2?');
    await expect(pb.getByTestId('question-text')).toBeVisible();
    await expect(page.getByTestId('host-question')).toHaveText('Сколько будет 2 + 2?');
    await expect(pa.getByTestId('timer')).toContainText('с');
    await pa.getByRole('button', { name: /Четыре/ }).click();
    await expect(pa.getByTestId('answer-accepted')).toBeVisible();
    await expect(page.getByTestId('answered-count')).toContainText('Ответили: 1 из 2');
    await pb.getByRole('button', { name: /Пять/ }).click(); // everyone answered -> early end

    await expect(pa.getByTestId('result-title')).toHaveText('Верно!');
    await expect(pb.getByTestId('result-title')).toHaveText('Неверно');
    await expect(pb.getByTestId('result-points')).toHaveText('+0');
    await expect(pa.getByTestId('my-rank')).toHaveText('1');
    expect(Number((await pa.getByTestId('result-points').innerText()).replace('+', ''))).toBeGreaterThan(500);
    // host sees the distribution and the leaderboard
    await expect(page.getByTestId('correct-option')).toHaveCount(1);
    await expect(page.getByTestId('leaderboard-row').first()).toContainText(ana.nickname);

    // ---- question 2 (multiple choice)
    await page.getByRole('button', { name: 'Следующий вопрос →' }).click();
    await expect(pa.getByTestId('question-text')).toHaveText('Выберите простые числа');
    await pa.getByRole('button', { name: '2', exact: true }).click();
    await pa.getByRole('button', { name: '3', exact: true }).click();
    await pa.getByRole('button', { name: 'Ответить' }).click();
    await pb.getByRole('button', { name: '2', exact: true }).click(); // only one of two correct ones
    await pb.getByRole('button', { name: 'Ответить' }).click();
    await expect(pa.getByTestId('result-title')).toHaveText('Верно!');
    await expect(pb.getByTestId('result-title')).toHaveText('Неверно');

    // ---- finish
    await page.getByRole('button', { name: 'Показать итоги' }).click();
    await expect(pa.getByTestId('final-rank')).toContainText('Вы заняли 1 место');
    await expect(pb.getByTestId('final-rank')).toContainText('Вы заняли 2 место');
    await expect(page.getByRole('heading', { name: 'Игра завершена' })).toBeVisible();

    // ---- results page + CSV
    await page.getByRole('link', { name: 'Подробные результаты' }).click();
    await expect(page.getByTestId('results-table').locator('tbody tr')).toHaveCount(2);
    await expect(page.getByTestId('results-table')).toContainText('Боб');
    await expect(page.getByTestId('question-stats').locator('tbody tr')).toHaveCount(2);
    await expect(page.getByTestId('question-stats')).toContainText('50%');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Скачать CSV' }).click()]);
    expect(download.suggestedFilename()).toMatch(/quizlive-game-\d+\.csv/);
    const csv = require('fs').readFileSync(await download.path(), 'utf8');
    expect(csv).toContain('Rank,Nickname,Score');
    expect(csv).toContain('Боб');

    // ---- history of the registered player
    await pa.goto('/profile');
    await expect(pa.getByTestId('stat-played')).toHaveText('1');
    await expect(pa.getByTestId('stat-wins')).toHaveText('1');
    await expect(pa.getByTestId('history-table')).toContainText('Игрок');
    await page.goto('/profile');
    await expect(page.getByTestId('stat-hosted')).toHaveText('1');

    await ctxA.close();
    await bob.context.close();
  });

  test('an unanswered question ends by timeout; a player who reloads the page rejoins with the same score', async ({ page, request, browser }) => {
    const { pin } = await startHosting(page, request, browser, {
      questions: [{ text: 'Быстрый вопрос', type: 'truefalse', timeLimitSec: 5, points: 1000, options: [{ text: 'Верно', isCorrect: true }, { text: 'Неверно' }] }],
    });
    const p1 = await newPlayer(browser, pin, 'Тихий');
    const p2 = await newPlayer(browser, pin, 'Быстрый');
    await page.getByRole('button', { name: 'Начать игру' }).click();
    await p2.page.getByRole('button', { name: /Верно/ }).first().click();
    await expect(p2.page.getByTestId('answer-accepted')).toBeVisible();

    // reload mid-question: the session is restored from sessionStorage + server snapshot
    await p2.page.reload();
    await expect(p2.page.getByTestId('answer-accepted')).toBeVisible();
    await expect(p2.page.getByTestId('my-nickname')).toHaveText('Быстрый');

    // "Тихий" never answers: the server closes the question when the timer runs out
    await expect(p1.page.getByTestId('result-title')).toHaveText('Время вышло', { timeout: 15_000 });
    await expect(p2.page.getByTestId('result-title')).toHaveText('Верно!');
    await page.getByRole('button', { name: 'Показать итоги' }).click();
    await expect(p2.page.getByTestId('final-rank')).toContainText('1 место');
    await expect(p1.page.getByTestId('final-rank')).toContainText('2 место');
    await p1.context.close();
    await p2.context.close();
  });

  test('joining validation: wrong PIN, duplicate nickname, late join; host can kick a player', async ({ page, request, browser }) => {
    const { pin } = await startHosting(page, request, browser);

    const guest = await browser.newContext();
    const g = await guest.newPage();
    await g.goto('/join');
    await g.getByLabel('PIN-код').fill('000000');
    await g.getByLabel('Никнейм').fill('Nobody');
    await g.getByRole('button', { name: 'Войти', exact: true }).click();
    await expect(g.getByRole('alert')).toContainText('не найдена');

    const first = await newPlayer(browser, pin, 'Дубликат');
    const g2 = await guest.newPage();
    await g2.goto(`/join?pin=${pin}`);
    await g2.getByLabel('Никнейм').fill('дубликат');
    await g2.getByRole('button', { name: 'Войти', exact: true }).click();
    await expect(g2.getByRole('alert')).toContainText('уже занят');

    // host kicks the first player
    await expect(page.getByTestId('player-count')).toHaveText('Игроков: 1');
    await page.getByRole('button', { name: 'Исключить Дубликат' }).click();
    await expect(first.page.getByRole('heading', { name: 'Вас исключили из игры' })).toBeVisible();
    await expect(page.getByTestId('player-count')).toHaveText('Игроков: 0');

    // after the game has started nobody new can join
    const solo = await newPlayer(browser, pin, 'Единственный');
    await page.getByRole('button', { name: 'Начать игру' }).click();
    await expect(solo.page.getByTestId('question-text')).toBeVisible();
    const late = await guest.newPage();
    await late.goto(`/join?pin=${pin}`);
    await late.getByLabel('Никнейм').fill('Опоздавший');
    await late.getByRole('button', { name: 'Войти', exact: true }).click();
    await expect(late.getByRole('alert')).toContainText('уже началась');
    await guest.close();
    await first.context.close();
    await solo.context.close();
  });

  test('only the owner of a game can open its host console and results', async ({ page, request, browser }) => {
    await startHosting(page, request, browser);
    const hostUrl = page.url();
    const stranger = await apiRegister(request);
    const ctx = await browser.newContext();
    const sp = await ctx.newPage();
    await uiLogin(sp, { email: stranger.email });
    await expect(sp.getByTestId('current-user')).toBeVisible();
    await sp.goto(hostUrl);
    await expect(sp.getByRole('alert')).toContainText('не ваша');
    await ctx.close();
  });
});
