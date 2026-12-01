# QuizLive — платформа для проведения викторин и квизов в реальном времени

Курсовой проект по дисциплине «Интернет-технологии и веб-программирование» (БГУИР, дистанционная форма).
Ведущий запускает игру, участники заходят по PIN-коду с телефона и отвечают на вопросы одновременно, с таймером; таблица лидеров обновляется в реальном времени.

Работающее приложение: https://quizlive.cloudyyy.tech

## Возможности

- **Аккаунты и безопасность**: регистрация/вход (JWT + refresh-токен в httpOnly cookie), роли `user` / `moderator` / `admin`, блокировка после неудачных входов, журнал подозрительных действий.
- **Конструктор квизов**: квизы, вопросы трёх типов (один ответ, несколько ответов, верно/неверно), категории, сложность, публикация, поиск и фильтры.
- **Игра в реальном времени** (Socket.IO): комнаты по PIN, лобби, серверный таймер, очки за скорость, лидерборд, переподключение игрока, исключение игроков.
- **Результаты и аналитика**: итоговая таблица, статистика по вопросам, история игр, экспорт CSV.
- **Администрирование**: пользователи (роль, блокировка, удаление), модерация квизов, журнал безопасности.
- **Эксплуатация**: `/health`, `/metrics`, `/status`, CI/CD (GitHub Actions) с автодеплоем на VPS, мониторинг uptime (Uptime Kuma), логи (Grafana Loki), ошибки (GlitchTip), уведомления в Telegram.

## Стек

Node.js 22 · Express 5 · Sequelize · PostgreSQL 16 · Socket.IO · React 19 + Vite · React Router · TanStack Query · Jest + supertest · Playwright · Docker Compose · nginx.

## Быстрый старт (Docker)

```bash
cp .env.example .env              # при необходимости поправьте секреты
docker compose up -d --build
```

| Сервис | Адрес |
|---|---|
| Веб-приложение (nginx + React) | http://localhost:8080 |
| API | http://localhost:4000 (`/health`, `/metrics`, `/status`); через веб — http://localhost:8080/api |
| Swagger UI | http://localhost:4000/docs |
| PostgreSQL | localhost:5433 (`quiz` / `quiz`, база `quizlive`) |

Администратор создаётся автоматически из `ADMIN_EMAIL` / `ADMIN_PASSWORD` (по умолчанию `admin@quizlive.local` / `Admin#12345`).

Как сыграть: войдите (или зарегистрируйтесь) → откройте опубликованный квиз → «▶ Запустить игру» → покажите PIN участникам → они открывают `/join`, вводят PIN и никнейм.

Демо-данные (пользователи и квизы): `node scripts/seed-demo.mjs` при запущенном стеке.

## Разработка

```bash
docker compose up -d db
cd server && npm install && npm run dev      # API на :4000
cd client && npm install && npm run dev      # http://localhost:5173 (API проксируется на :4000)
```

## Тесты

```bash
# API: Jest + supertest на отдельной базе quizlive_test (нужен запущенный db)
docker compose up -d db && cd server && npm test

# E2E: Playwright в Google Chrome против полного стека (лимиты запросов подняты, таймеры ускорены)
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d --build
cd e2e && npm install && npx playwright test

# Коллекция Postman (Newman)
npx newman run docs/postman/quizlive.postman_collection.json
```

## Продакшен

| Что | Ссылка |
|---|---|
| Приложение (frontend) | https://quizlive.cloudyyy.tech |
| API (backend) | https://quizlive.cloudyyy.tech/api — [`/health`](https://quizlive.cloudyyy.tech/api/health), [`/metrics`](https://quizlive.cloudyyy.tech/api/metrics), [Swagger](https://quizlive.cloudyyy.tech/api/docs) |
| Дашборд метрик | https://quizlive.cloudyyy.tech/api/status |
| Мониторинг uptime (Uptime Kuma) | https://uptime.quizlive.cloudyyy.tech/status/quizlive |
| Сбор ошибок (GlitchTip) | https://errors.quizlive.cloudyyy.tech |
| Логи (Grafana + Loki) | https://logs.quizlive.cloudyyy.tech |
| CI/CD (GitHub Actions) | https://github.com/cloud-yyy/quizlive/actions |
| Уведомления | Telegram-бот «monitoring»: сборка (GitHub Actions) и падение сервера (Uptime Kuma) |

Деплой — автоматически при push в `main`, `ipr22` или `kr22`. Устройство сервера, первичная настройка и секреты — `docs/DEPLOY_AND_MONITORING.md`. Продакшен-стек локально: `cp deploy/.env.prod.example .env`, заполнить, `docker compose -f docker-compose.prod.yml up -d --build`.

## Документация

| Файл | Содержание |
|---|---|
| `docs/ARCHITECTURE.md` | архитектура, модель данных, поток игры |
| `docs/API.md`, Swagger `/docs` | REST API, роли, меры безопасности |
| `docs/REALTIME.md` | протокол Socket.IO и правила подсчёта очков |
| `docs/OPTIMIZATIONS.md` | оптимизации клиента (КР №2) и как их проверить |
| `docs/DEPLOY_AND_MONITORING.md` | CI/CD, деплой на VPS, Uptime Kuma, GlitchTip, Loki, Telegram |
| `docs/postman/` | коллекция Postman (`node docs/postman/build-collection.js` пересобирает) |

## Структура

```
server/   Express + Sequelize + Socket.IO   (src/{routes,controllers,middleware,models,game,docs})
client/   React + Vite                      (src/{pages,components,hooks,api,context})
e2e/      Playwright-тесты
docs/     документация и Postman
deploy/   продакшен: nginx, мониторинг, скрипты деплоя
scripts/  демо-данные
db/       init-скрипт (тестовая БД)
```

## Ветки (работы по дисциплине)

| Ветка | Работа | Что внутри |
|---|---|---|
| `ipr21` | ИПР 1 — безопасный REST API | auth, роли, меры защиты, CRUD квизов |
| `kr21` | КР 1 — серверная разработка | вопросы/варианты, поиск и фильтры, статистика, Swagger |
| `ipr22` | ИПР 2 — деплой и мониторинг | CI/CD, автодеплой на VPS, `/health` `/metrics`, Uptime Kuma, GlitchTip, Loki |
| `kr22` | КР 2 — интеграция и оптимизация | клиент: список/детали/редактор, Router, 4 оптимизации |
| `main` | курсовая работа | всё вместе + игра в реальном времени, результаты, профиль, админка |
