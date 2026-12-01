# Архитектура QuizLive

## Компоненты

```mermaid
flowchart LR
  subgraph Browser
    SPA[React SPA<br/>Router · Query · Context]
  end
  subgraph Web[nginx :80]
    STATIC[статические файлы]
    PROXY[/api → server<br/>/socket.io → server/]
  end
  subgraph Server[Node.js :4000]
    REST[Express REST API<br/>auth · quizzes · games · admin]
    RT[Socket.IO<br/>игровой движок]
    LOG[winston → Loki<br/>ошибки → GlitchTip]
  end
  DB[(PostgreSQL)]
  SPA -- HTTP/WS --> Web
  Web --> REST
  Web --> RT
  REST --> DB
  RT --> DB
  REST --> LOG
```

## Модель данных

```mermaid
erDiagram
  USER ||--o{ QUIZ : owns
  USER ||--o{ REFRESH_TOKEN : has
  USER ||--o{ GAME : hosts
  USER |o--o{ PLAYER : "plays as"
  QUIZ ||--o{ QUESTION : contains
  QUESTION ||--o{ OPTION : has
  QUIZ |o--o{ GAME : "played in"
  GAME ||--o{ PLAYER : has
  PLAYER ||--o{ PLAYER_ANSWER : gives
  SECURITY_LOG {
    int id
    string event
    string ip
    json meta
  }
  USER { int id string email string passwordHash string nickname enum role bool isBlocked int failedAttempts datetime lockUntil }
  QUIZ { int id string title string slug enum difficulty string category bool isPublic enum status }
  QUESTION { int id string text enum type int timeLimitSec int points int position }
  OPTION { int id string text bool isCorrect }
  GAME { int id string pin string quizTitle enum status json snapshot }
  PLAYER { int id string nickname int score int correctCount int rank }
  PLAYER_ANSWER { int id int questionId json selectedOptionIds bool isCorrect int timeMs int points }
```

## Ключевые решения

- **Авторитетный сервер**: таймер, проверка ответов и подсчёт очков — только на сервере; клиент получает вопрос без признака правильности.
- **Токены**: короткоживущий access JWT хранится в памяти SPA; refresh-токен — в httpOnly cookie, в БД лежит только его SHA-256, при каждом обновлении токен ротируется, повторное использование отзывает все сессии.
- **Снимок квиза**: при создании игры вопросы копируются в `games.snapshot`, поэтому правки или удаление квиза не ломают историю и статистику.
- **Игры в памяти + результаты в БД**: активная игра живёт в памяти процесса (быстро, просто), ответы и очки записываются после каждого вопроса. Минус — один экземпляр сервера; при масштабировании нужен Redis-адаптер Socket.IO.
- **Безопасность**: Helmet, rate limiting (общий и усиленный для `/auth`), Joi-валидация с отклонением неизвестных полей, CORS white list, generic-ошибки в production, журнал подозрительных действий (файл + таблица `security_logs`).
