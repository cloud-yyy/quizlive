# Протокол реального времени (Socket.IO)

Подключение: `io(<origin>, { transports: ['websocket'], auth: { token: <accessToken> } })`. Токен нужен только ведущему (игроки могут быть гостями). За nginx путь `/socket.io/` проксируется на сервер.

Сервер — единственный источник истины: он держит таймер, проверяет ответы и считает очки. Правильные ответы **никогда** не отправляются до окончания вопроса.

## Жизненный цикл игры

```
POST /games (REST)  ->  lobby  ->  question  ->  reveal  ->  question ... ->  finished
                          ^           (таймер или все ответили)   ^ ведущий жмёт «Далее»
```

## Клиент → сервер (все с acknowledgement `{ ok, error?, code?, ... }`)

| Событие | Кто | Payload | Описание |
|---|---|---|---|
| `host:join` | ведущий | `{ gameId }` | Подключиться к своей игре (иначе `forbidden`). Ответ содержит `snapshot` — полное состояние (для переподключения). |
| `player:join` | игрок | `{ pin, nickname?, playerToken? }` | Войти в лобби. Ответ: `playerToken` (хранится в sessionStorage — по нему игрок возвращается после перезагрузки) и `snapshot`. Ошибки: `not_found`, `invalid_nickname`, `nickname_taken`, `game_started`, `game_full`. |
| `game:start` | ведущий | — | Начать игру (нужен ≥ 1 игрок). |
| `answer:submit` | игрок | `{ questionId, optionIds[] }` | Ответ. Ошибки: `already_answered`, `too_late`, `stale_question`, `invalid_answer`. |
| `question:end` | ведущий | — | Завершить вопрос досрочно. |
| `question:next` | ведущий | — | Следующий вопрос / итоги (после `reveal`). |
| `game:finish` | ведущий | — | Завершить игру досрочно. |
| `player:kick` | ведущий | `{ playerId }` | Исключить игрока (только в лобби). |

## Сервер → клиент

| Событие | Получатели | Payload |
|---|---|---|
| `lobby:update` | ведущий | `{ players: [{ id, nickname, connected }] }` |
| `question:start` | все | `{ index, total, question: { id, text, type, timeLimitSec, points, options: [{ id, text }] }, durationMs, remainingMs }` |
| `answer:count` | ведущий | `{ answered, total }` |
| `question:end` | все | `{ questionId, correctOptionIds, distribution, leaderboard (топ-5), answered, players, isLast }` |
| `answer:result` | конкретный игрок | `{ answered, isCorrect, points, score, rank, correctOptionIds }` |
| `leaderboard:update` | ведущий | `{ leaderboard }` |
| `game:finished` | все | `{ leaderboard, gameId }` |
| `player:kicked` | исключённый игрок | — |

## Очки

За верный ответ: `points × (1 − 0.5 × t / T)` (мгновенно — 100 %, в последнюю секунду — 50 %). Неверно или без ответа — 0. Для вопросов с несколькими ответами верен только точный набор. Одинаковые очки — одинаковое место.

## Ограничения

Активные игры хранятся в памяти одного экземпляра сервера (на бесплатном хостинге экземпляр один); результаты сохраняются в PostgreSQL после каждого вопроса и при завершении. При перезапуске сервера незавершённые игры помечаются `aborted`.
