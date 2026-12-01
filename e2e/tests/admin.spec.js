const { test, expect } = require('@playwright/test');
const { ADMIN, apiRegister, adminHeaders, apiPublishedQuiz, uiLogin, uniq } = require('./helpers');

test.describe('Administration & moderation', () => {
  test('regular users cannot open the admin area', async ({ page, request }) => {
    const u = await apiRegister(request);
    await uiLogin(page, { email: u.email });
    await expect(page.getByTestId('current-user')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Админка' })).toHaveCount(0);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/$/);
  });

  test('admin manages users: change role, block (blocked user cannot sign in), delete', async ({ page, request }) => {
    const target = await apiRegister(request, uniq('target'));
    await uiLogin(page, { email: ADMIN.email, password: ADMIN.password });
    await expect(page.getByTestId('current-user')).toBeVisible();
    await page.getByRole('link', { name: 'Админка' }).click();
    await expect(page.getByRole('heading', { name: 'Администрирование' })).toBeVisible();

    const row = page.getByRole('row').filter({ hasText: target.email });
    await row.getByLabel(`Роль ${target.email}`).selectOption('moderator');
    await expect(row.getByLabel(`Роль ${target.email}`)).toHaveValue('moderator');

    await row.getByRole('button', { name: 'Заблокировать' }).click();
    await expect(row).toContainText('заблокирован');
    const blocked = await request.post('/api/auth/login', { data: { email: target.email, password: 'Str0ng#Pass' } });
    expect(blocked.status()).toBe(403);
    await row.getByRole('button', { name: 'Разблокировать' }).click();
    await expect(row).toContainText('активен');

    page.once('dialog', (d) => d.accept());
    await row.getByRole('button', { name: 'Удалить' }).click();
    await expect(page.getByRole('row').filter({ hasText: target.email })).toHaveCount(0);

    // the admin cannot change their own role or block themselves
    const own = page.getByRole('row').filter({ hasText: ADMIN.email });
    await expect(own.getByLabel(`Роль ${ADMIN.email}`)).toBeDisabled();
  });

  test('moderator hides a quiz from the public library and restores it; security log is visible', async ({ page, request, browser }) => {
    const owner = await apiRegister(request, uniq('own'));
    const title = uniq('Модерируемый ');
    const quiz = await apiPublishedQuiz(request, owner.headers, { title });

    // promote a fresh user to moderator through the admin API
    const mod = await apiRegister(request, uniq('mod'));
    const ah = await adminHeaders(request);
    expect((await request.patch(`/api/users/${mod.user.id}/role`, { headers: ah, data: { role: 'moderator' } })).status()).toBe(200);

    // some suspicious activity to find in the log
    await request.post('/api/auth/login', { data: { email: 'nobody@e2e.local', password: 'Wrong#Pass1' } });

    await uiLogin(page, { email: mod.email });
    await expect(page.getByTestId('current-user')).toBeVisible();
    await page.getByRole('link', { name: 'Модерация' }).click();
    await expect(page.getByRole('heading', { name: 'Модерация' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Пользователи' })).toHaveCount(0); // admin-only tab

    const row = page.getByRole('row').filter({ hasText: title });
    await row.getByRole('button', { name: 'Скрыть' }).click();
    await expect(page.getByRole('row').filter({ hasText: title })).toHaveCount(0);

    const anon = await browser.newContext();
    const ap = await anon.newPage();
    await ap.goto(`/quizzes/${quiz.id}`);
    await expect(ap.getByRole('alert')).toContainText('не найден');
    await anon.close();

    await page.getByLabel('Статус').selectOption('hidden');
    await page.getByRole('row').filter({ hasText: title }).getByRole('button', { name: 'Восстановить' }).click();
    await expect(page.getByRole('row').filter({ hasText: title })).toHaveCount(0);
    expect((await request.get(`/api/quizzes/${quiz.id}`)).status()).toBe(200);

    await page.getByRole('tab', { name: 'Журнал безопасности' }).click();
    await expect(page.getByTestId('security-table')).toContainText('login_failed');
    await page.getByLabel('Тип события').selectOption('login_failed');
    await expect(page.getByTestId('security-table').locator('tbody tr').first()).toContainText('login_failed');
  });
});
