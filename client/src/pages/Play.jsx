import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Leaderboard from '../components/Leaderboard'
import TimerBar from '../components/TimerBar'
import useGame from '../hooks/useGame'
import { Spinner } from '../components/Feedback'

const SHAPES = ['▲', '◆', '●', '■', '★', '⬟']

export default function Play() {
  const { pin } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const nickname = location.state?.nickname
  const { state, submitAnswer } = useGame({ role: 'player', pin, nickname })
  const [selected, setSelected] = useState([])
  const [submitError, setSubmitError] = useState('')

  const answer = async (ids) => {
    setSubmitError('')
    const res = await submitAnswer(ids)
    if (!res.ok) setSubmitError(res.error)
  }

  if (state.phase === 'error') {
    return (
      <section className="card auth-card" role="alert">
        <h1>Не получилось войти</h1>
        <p>{state.error}</p>
        <button className="btn btn-primary" onClick={() => navigate('/join')}>Ввести PIN заново</button>
      </section>
    )
  }
  if (state.phase === 'kicked') {
    return (
      <section className="card auth-card" role="alert">
        <h1>Вас исключили из игры</h1>
        <Link className="btn btn-primary" to="/join">Войти в другую игру</Link>
      </section>
    )
  }
  if (state.phase === 'connecting') return <Spinner label="Подключаемся к игре…" />

  const header = (
    <div className="play-head">
      <span className="chip">PIN {pin}</span>
      <span className="who" data-testid="my-nickname">{state.you?.nickname}</span>
      <span className="chip" data-testid="my-score">{state.you?.score ?? 0} очк.</span>
      {!state.connected && <span className="chip chip-hard">Переподключение…</span>}
    </div>
  )

  if (state.phase === 'lobby') {
    return (
      <>
        {header}
        <section className="card center-card">
          <h1>Вы в игре!</h1>
          <p className="lead">{state.quizTitle}</p>
          <p className="muted" data-testid="lobby-count">Игроков в комнате: {state.players.length}. Ждём, пока ведущий начнёт игру…</p>
        </section>
      </>
    )
  }

  if (state.phase === 'question' && state.question) {
    const q = state.question
    const multiple = q.type === 'multiple'
    const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
    return (
      <>
        {header}
        <TimerBar deadline={state.deadline} durationMs={state.durationMs} />
        <p className="muted center">Вопрос {state.index + 1} из {state.total}{multiple ? ' · выберите все верные ответы' : ''}</p>
        <h1 className="question-text" data-testid="question-text">{q.text}</h1>
        {state.answered ? (
          <section className="card center-card" role="status" data-testid="answer-accepted">
            <h2>Ответ принят</h2>
            <p className="muted">Ждём остальных игроков…</p>
          </section>
        ) : (
          <>
            <div className={`answers ${q.options.length <= 2 ? 'answers-2' : ''}`}>
              {q.options.map((o, i) => (
                <button
                  key={o.id}
                  className={`answer answer-${i % 6} ${selected.includes(o.id) ? 'is-selected' : ''}`}
                  aria-pressed={multiple ? selected.includes(o.id) : undefined}
                  onClick={() => (multiple ? toggle(o.id) : answer([o.id]))}
                >
                  <span className="shape" aria-hidden="true">{SHAPES[i % SHAPES.length]}</span>
                  {o.text}
                </button>
              ))}
            </div>
            {multiple && (
              <div className="center">
                <button className="btn btn-primary btn-lg" disabled={!selected.length} onClick={() => answer(selected)}>Ответить</button>
              </div>
            )}
            {submitError && <p className="form-error center" role="alert">{submitError}</p>}
          </>
        )}
      </>
    )
  }

  if (state.phase === 'reveal') {
    const r = state.result
    const correct = new Set(state.reveal?.correctOptionIds || [])
    return (
      <>
        {header}
        <section className={`card center-card result ${r?.isCorrect ? 'result-ok' : 'result-bad'}`} role="status" data-testid="result-card">
          <h1 data-testid="result-title">{!r?.answered ? 'Время вышло' : r.isCorrect ? 'Верно!' : 'Неверно'}</h1>
          <p className="big" data-testid="result-points">+{r?.points ?? 0}</p>
          <p className="muted">Ваше место: <b data-testid="my-rank">{r?.rank ?? state.you?.rank ?? '—'}</b> · Всего очков: {r?.score ?? state.you?.score ?? 0}</p>
          {state.question && (
            <p className="muted">Правильный ответ: {state.question.options.filter((o) => correct.has(o.id)).map((o) => o.text).join(', ')}</p>
          )}
        </section>
        <Leaderboard rows={state.leaderboard} youId={state.you?.id} limit={5} />
        <p className="muted center">{state.reveal?.isLast ? 'Это был последний вопрос — ждём итогов' : 'Ждём следующий вопрос…'}</p>
      </>
    )
  }

  if (state.phase === 'finished') {
    const me = state.leaderboard.find((r) => r.id === state.you?.id)
    return (
      <>
        {header}
        <section className="card center-card">
          <h1>Игра окончена</h1>
          {me && <p className="lead" data-testid="final-rank">Вы заняли {me.rank} место · {me.score} очк.</p>}
        </section>
        <Leaderboard rows={state.leaderboard} youId={state.you?.id} title="Итоговая таблица" />
        <div className="center"><Link className="btn btn-primary" to="/join">Сыграть ещё</Link></div>
      </>
    )
  }
  return null
}
