import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { gameApi } from '../api/client'
import { Spinner } from '../components/Feedback'
import Leaderboard from '../components/Leaderboard'
import TimerBar from '../components/TimerBar'
import useGame from '../hooks/useGame'

export default function Host() {
  const { gameId } = useParams()
  const { state, start, next, endQuestion, finish, kick } = useGame({ role: 'host', gameId: Number(gameId) })
  const [actionError, setActionError] = useState('')

  const run = async (fn) => {
    setActionError('')
    const res = await fn()
    if (!res.ok) setActionError(res.error)
  }

  if (state.phase === 'error') {
    return (
      <section className="card auth-card" role="alert">
        <h1>Игра недоступна</h1>
        <p>{state.error}</p>
        <Link className="btn btn-primary" to="/quizzes">В библиотеку</Link>
      </section>
    )
  }
  if (state.phase === 'connecting') return <Spinner label="Подключаемся…" />

  const joinUrl = `${window.location.origin}/join?pin=${state.pin}`
  const connectedCount = state.players.filter((p) => p.connected).length

  return (
    <>
      <div className="play-head">
        <span className="chip">{state.quizTitle}</span>
        <span className="chip">PIN {state.pin}</span>
        {!state.connected && <span className="chip chip-hard">Переподключение…</span>}
        {state.phase !== 'lobby' && state.phase !== 'finished' && <span className="chip">Вопрос {state.index + 1} / {state.total}</span>}
      </div>
      {actionError && <p className="form-error center" role="alert">{actionError}</p>}

      {state.phase === 'lobby' && (
        <>
          <section className="card center-card">
            <p className="muted">Присоединяйтесь на <b>{window.location.host}/join</b> и введите PIN</p>
            <p className="pin" data-testid="pin">{state.pin}</p>
            <p className="muted small">{joinUrl}</p>
            <p className="lead" data-testid="player-count">Игроков: {state.players.length}</p>
            <button className="btn btn-primary btn-lg" disabled={!state.players.length} onClick={() => run(start)}>Начать игру</button>
          </section>
          <ul className="chips players" aria-label="Игроки">
            {state.players.map((p) => (
              <li key={p.id} className={`chip chip-player ${p.connected ? '' : 'is-offline'}`}>
                {p.nickname}
                <button className="chip-x" onClick={() => run(() => kick(p.id))} aria-label={`Исключить ${p.nickname}`}>✕</button>
              </li>
            ))}
          </ul>
        </>
      )}

      {state.phase === 'question' && state.question && (
        <>
          <TimerBar deadline={state.deadline} durationMs={state.durationMs} />
          <h1 className="question-text" data-testid="host-question">{state.question.text}</h1>
          <div className="answers answers-host">
            {state.question.options.map((o, i) => (
              <div key={o.id} className={`answer answer-${i % 6} static`}>{o.text}</div>
            ))}
          </div>
          <p className="center lead" data-testid="answered-count">Ответили: {state.answeredCount} из {connectedCount}</p>
          <div className="center"><button className="btn btn-ghost" onClick={() => run(endQuestion)}>Завершить вопрос</button></div>
        </>
      )}

      {state.phase === 'reveal' && state.reveal && (
        <>
          <h1 className="question-text">{state.question?.text}</h1>
          <section className="card" aria-label="Распределение ответов">
            {(state.question?.options || []).map((o, i) => {
              const count = state.reveal.distribution[o.id] || 0
              const total = Math.max(1, state.reveal.answered)
              const ok = state.reveal.correctOptionIds.includes(o.id)
              return (
                <div key={o.id} className={`dist ${ok ? 'dist-ok' : ''}`} data-testid={ok ? 'correct-option' : 'wrong-option'}>
                  <span className="dist-label">{ok ? '✓ ' : ''}{o.text}</span>
                  <span className="dist-bar"><span className={`dist-fill answer-${i % 6}`} style={{ width: `${(count / total) * 100}%` }} /></span>
                  <span className="dist-count">{count}</span>
                </div>
              )
            })}
          </section>
          <Leaderboard rows={state.leaderboard} limit={5} />
          <div className="center">
            <button className="btn btn-primary btn-lg" onClick={() => run(next)}>{state.reveal.isLast ? 'Показать итоги' : 'Следующий вопрос →'}</button>
          </div>
        </>
      )}

      {state.phase === 'finished' && (
        <>
          <section className="card center-card"><h1>Игра завершена</h1></section>
          <Leaderboard rows={state.leaderboard} title="Итоговая таблица" />
          <div className="center actions">
            <Link className="btn btn-primary" to={`/games/${state.gameId}/results`}>Подробные результаты</Link>
            <button className="btn btn-ghost" onClick={() => gameApi.downloadCsv(state.gameId)}>Скачать CSV</button>
            <Link className="btn btn-ghost" to="/quizzes">В библиотеку</Link>
          </div>
        </>
      )}

      {(state.phase === 'lobby' || state.phase === 'question' || state.phase === 'reveal') && (
        <div className="center"><button className="linklike" onClick={() => window.confirm('Завершить игру досрочно?') && run(finish)}>Завершить игру досрочно</button></div>
      )}
    </>
  )
}
