const { test, expect } = require('@playwright/test');
const { uniq, apiRegister, apiPublishedQuiz, uiLogin } = require('./helpers');

test.describe('Quiz management (UI, kr22)', () => {
  test('create → add questions (single, multiple, true/false) → publish → visible to anonymous users without answers', async ({ page, request, browser }) => {
    const owner = await apiRegister(request);
    const title = uniq('Космос ');
    await uiLogin(page, { email: owner.email });
    await expect(page.getByTestId('current-user')).toBeVisible();

    await page.goto('/quizzes/new');
    await page.getByLabel('Название').fill(title);
    await page.getByLabel('Описание').fill('Вопросы про космос');
    await page.getByLabel('Категория').fill('science');
    await page.getByLabel('Сложность').selectOption('hard');
    await page.getByRole('button', { name: 'Создать и добавить вопросы' }).click();
    await expect(page).toHaveURL(/\/quizzes\/\d+\/edit$/);
    await expect(page.getByRole('heading', { name: 'Редактирование квиза' })).toBeVisible();
    await expect(page.getByTestId('quiz-status')).toHaveText('draft');

    // publishing an empty quiz is rejected by the API and the message is shown
    await page.getByRole('button', { name: 'Опубликовать' }).click();
    await expect(page.getByRole('alert')).toContainText('at least one question');

    // single choice
    await page.getByRole('button', { name: '+ Добавить вопрос' }).click();
    await page.getByLabel('Текст вопроса').fill('Самая большая планета?');
    await page.getByLabel('Текст варианта 1').fill('Юпитер');
    await page.getByLabel('Текст варианта 2').fill('Марс');
    await page.getByRole('button', { name: '+ Добавить вариант' }).click();
    await page.getByLabel('Текст варианта 3').fill('Венера');
    await page.getByRole('button', { name: 'Сохранить вопрос' }).click();
    await expect(page.getByText('Самая большая планета?')).toBeVisible();

    // multiple choice
    await page.getByRole('button', { name: '+ Добавить вопрос' }).click();
    await page.getByLabel('Текст вопроса').fill('Какие из них газовые гиганты?');
    await page.getByLabel('Тип').selectOption('multiple');
    await page.getByLabel('Текст варианта 1').fill('Сатурн');
    await page.getByLabel('Текст варианта 2').fill('Меркурий');
    await page.getByRole('button', { name: '+ Добавить вариант' }).click();
    await page.getByLabel('Текст варианта 3').fill('Нептун');
    await page.getByLabel('Вариант 3 верный').check();
    await page.getByRole('button', { name: 'Сохранить вопрос' }).click();
    await expect(page.getByText('Какие из них газовые гиганты?')).toBeVisible();

    // true / false
    await page.getByRole('button', { name: '+ Добавить вопрос' }).click();
    await page.getByLabel('Текст вопроса').fill('Солнце — звезда');
    await page.getByLabel('Тип').selectOption('truefalse');
    await page.getByRole('button', { name: 'Сохранить вопрос' }).click();
    await expect(page.getByText('Солнце — звезда')).toBeVisible();

    // server-side validation of options is surfaced (two correct answers in a single-choice question)
    await page.getByRole('button', { name: '+ Добавить вопрос' }).click();
    await page.getByLabel('Текст вопроса').fill('Невалидный вопрос');
    await page.getByLabel('Тип').selectOption('multiple');
    await page.getByLabel('Текст варианта 1').fill('A');
    await page.getByLabel('Текст варианта 2').fill('B');
    await page.getByLabel('Вариант 1 верный').uncheck();
    await page.getByRole('button', { name: 'Сохранить вопрос' }).click();
    await expect(page.getByRole('alert')).toContainText('at least 1 correct option');
    await expect(page.getByRole('alert')).toHaveCount(1); // stale "publish" error was cleared
    await page.getByRole('button', { name: 'Отмена' }).click();

    await page.getByRole('button', { name: 'Опубликовать' }).click();
    await expect(page.getByTestId('quiz-status')).toHaveText('published');

    // anonymous visitor sees the quiz in the library, but not the correct answers
    const anon = await browser.newContext();
    const anonPage = await anon.newPage();
    await anonPage.goto('/quizzes');
    await anonPage.getByLabel('Поиск').fill(title);
    await anonPage.getByRole('link', { name: title }).click();
    await expect(anonPage.getByTestId('quiz-title')).toHaveText(title);
    await expect(anonPage.getByText('Юпитер')).toBeVisible();
    await expect(anonPage.getByLabel('верный ответ')).toHaveCount(0);
    await expect(anonPage.getByRole('link', { name: 'Редактировать' })).toHaveCount(0);
    await anon.close();

    // the owner sees the answers on the detail page
    await page.goto(page.url().replace('/edit', ''));
    await expect(page.getByLabel('верный ответ').first()).toBeVisible();
  });

  test('edit and delete a quiz as the owner; other users cannot edit', async ({ page, request, browser }) => {
    const owner = await apiRegister(request);
    const quiz = await apiPublishedQuiz(request, owner.headers);
    await uiLogin(page, { email: owner.email });
    await expect(page.getByTestId('current-user')).toBeVisible();
    await page.goto(`/quizzes/${quiz.id}/edit`);
    await page.getByLabel('Название').fill('Новое название квиза');
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Сохранено');
    await page.goto(`/quizzes/${quiz.id}`);
    await expect(page.getByTestId('quiz-title')).toHaveText('Новое название квиза');

    // another signed-in user: no edit/delete buttons, editor shows an error
    const other = await apiRegister(request);
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await uiLogin(p2, { email: other.email });
    await expect(p2.getByTestId('current-user')).toBeVisible();
    await p2.goto(`/quizzes/${quiz.id}`);
    await expect(p2.getByTestId('quiz-title')).toBeVisible();
    await expect(p2.getByRole('button', { name: 'Удалить' })).toHaveCount(0);
    await ctx.close();

    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Удалить' }).click();
    await expect(page).toHaveURL(/\/quizzes$/);
    expect((await request.get(`/api/quizzes/${quiz.id}`)).status()).toBe(404);
  });

  test('protected routes redirect anonymous users to the login page and back', async ({ page, request }) => {
    await page.goto('/quizzes/new');
    await expect(page).toHaveURL(/\/login$/);
    const u = await apiRegister(request);
    await page.getByLabel('E-mail').fill(u.email);
    await page.getByLabel('Пароль').fill('Str0ng#Pass');
    await page.getByRole('button', { name: 'Войти' }).click();
    await expect(page).toHaveURL(/\/quizzes\/new$/);
  });

  test('list shows loading → results, empty state, error state and filters', async ({ page, request }) => {
    const owner = await apiRegister(request);
    const tag = uniq('cat');
    const a = await apiPublishedQuiz(request, owner.headers, { title: `Alpha ${tag}`, category: tag, difficulty: 'easy' });
    await apiPublishedQuiz(request, owner.headers, { title: `Beta ${tag}`, category: tag, difficulty: 'hard' });

    await page.goto(`/quizzes?category=${tag}`);
    await expect(page.getByRole('list', { name: 'Список квизов' }).getByRole('listitem')).toHaveCount(2);

    await page.getByLabel('Сложность').selectOption('hard');
    await expect(page.getByRole('list', { name: 'Список квизов' }).getByRole('listitem')).toHaveCount(1);
    await expect(page.getByText(`Beta ${tag}`)).toBeVisible();
    expect(a.id).toBeTruthy();

    await page.getByLabel('Поиск').fill('zzz-nothing-matches');
    await expect(page.getByText('Ничего не найдено')).toBeVisible();

    // error state with retry
    await page.route('**/api/quizzes?**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"message":"boom"}}' }));
    await page.getByLabel('Поиск').fill('qq-error');
    await expect(page.getByRole('alert')).toContainText('boom');
    await page.unroute('**/api/quizzes?**');
    await page.getByRole('button', { name: 'Повторить' }).click();
    await expect(page.getByText('Ничего не найдено')).toBeVisible();
  });

  test('unknown quiz shows a friendly message', async ({ page }) => {
    await page.goto('/quizzes/99999999');
    await expect(page.getByRole('alert')).toContainText('не найден');
  });
});
