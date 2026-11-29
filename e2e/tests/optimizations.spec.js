const { test, expect } = require('@playwright/test');
const { uniq, apiRegister, apiPublishedQuiz } = require('./helpers');

/**
 * Evidence for the optimizations required by assignment "КР 2":
 *   #2  debounce of the search input
 *   #12 route-based code splitting (React.lazy + Suspense)
 *   #8  request caching (React Query)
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
});
