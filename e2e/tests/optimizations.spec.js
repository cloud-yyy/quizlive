const { test, expect } = require('@playwright/test');
const { uniq, apiRegister, apiPublishedQuiz, uiLogin } = require('./helpers');

/**
 * Evidence for the optimizations required by assignment "КР 2":
 *   #2  debounce of the search input
 *   #12 route-based code splitting (React.lazy + Suspense)
 *   #8  request caching (React Query)
 *   #6  optimistic update (deleting a question in the editor)
 */
test.describe('Optimizations (КР 2)', () => {
  test('debounce: typing quickly sends a single search request', async ({ page, request }) => {
    const owner = await apiRegister(request);
    const tag = uniq('dbn');
    await apiPublishedQuiz(request, owner.headers, { title: `Debounce ${tag}` });

    await page.goto('/quizzes');
    await expect(page.getByRole('list', { name: 'Список квизов' })).toBeVisible();

    const searches = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.pathname === '/api/quizzes' && u.searchParams.has('q')) searches.push(u.searchParams.get('q'));
    });
    const firstSearch = page.waitForRequest((r) => new URL(r.url()).searchParams.has('q'));
    await page.getByLabel('Поиск').pressSequentially(tag, { delay: 40 }); // ~12 key presses, 40 ms apart
    await firstSearch;
    await page.waitForTimeout(1000); // any further (non-debounced) requests would have arrived by now
    await expect(page.getByText(`Debounce ${tag}`)).toBeVisible();
    expect(searches).toEqual([tag]); // 1 request instead of one per keystroke
  });

  test('code splitting: a page chunk is downloaded only when its route is opened', async ({ page }) => {
    const chunks = [];
    page.on('request', (r) => {
      const m = new URL(r.url()).pathname.match(/\/assets\/(\w+)-[\w-]+\.js$/);
      if (m) chunks.push(m[1]);
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Викторины в реальном времени' })).toBeVisible();
    expect(chunks).toContain('Home');
    expect(chunks).not.toContain('Quizzes');
    expect(chunks).not.toContain('QuizEditor');
    await page.getByRole('link', { name: 'Библиотека', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Библиотека квизов' }).or(page.getByText('Пока нет'))).toBeVisible();
    expect(chunks).toContain('Quizzes');
    expect(chunks).not.toContain('QuizEditor'); // still not needed
  });

  test('caching: returning to a visited list does not refetch within the stale time', async ({ page }) => {
    let listCalls = 0;
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.pathname === '/api/quizzes') listCalls += 1;
    });
    await page.goto('/quizzes');
    await expect(page.getByRole('heading', { name: 'Библиотека квизов' }).or(page.getByText('Ничего не найдено'))).toBeVisible();
    const afterFirst = listCalls;
    expect(afterFirst).toBeGreaterThanOrEqual(1);
    await page.getByRole('link', { name: 'QuizLive' }).first().click(); // go Home (client-side navigation)
    await page.getByRole('link', { name: 'Библиотека', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Библиотека квизов' }).or(page.getByText('Ничего не найдено'))).toBeVisible();
    expect(listCalls).toBe(afterFirst);
  });

  test('optimistic update: a deleted question disappears before the server answers and comes back on error', async ({ page, request }) => {
    const owner = await apiRegister(request);
    const quiz = await apiPublishedQuiz(request, owner.headers, {
      questions: [
        { text: 'Первый вопрос?', type: 'single', options: [{ text: 'да', isCorrect: true }, { text: 'нет' }] },
        { text: 'Второй вопрос?', type: 'single', options: [{ text: 'да', isCorrect: true }, { text: 'нет' }] },
      ],
    });
    await uiLogin(page, { email: owner.email });
    await expect(page.getByTestId('current-user')).toBeVisible();
    await page.goto(`/quizzes/${quiz.id}/edit`);
    page.on('dialog', (d) => d.accept());
    const questionCard = (text) => page.locator('.card.question').filter({ hasText: text });

    // 1) slow server: the question is gone while DELETE is still pending
    let release;
    const held = new Promise((r) => { release = r; });
    await page.route('**/api/questions/*', async (route) => {
      if (route.request().method() !== 'DELETE') return route.continue();
      await held;
      return route.continue();
    });
    await questionCard('Первый вопрос?').getByRole('button', { name: 'Удалить' }).click();
    await expect(questionCard('Первый вопрос?')).toHaveCount(0); // removed without waiting for the response
    const deleted = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/api/questions/'));
    release();
    expect((await deleted).status()).toBe(204);
    await expect(questionCard('Первый вопрос?')).toHaveCount(0);
    await page.unroute('**/api/questions/*');

    // 2) server error: the question is restored and the error is shown
    await page.route('**/api/questions/*', (route) =>
      route.request().method() === 'DELETE'
        ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Internal server error' } }) })
        : route.continue(),
    );
    await questionCard('Второй вопрос?').getByRole('button', { name: 'Удалить' }).click();
    await expect(page.getByRole('alert')).toContainText('Internal server error');
    await expect(questionCard('Второй вопрос?')).toHaveCount(1);
  });
});
