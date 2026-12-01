import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { errorMessage, gameApi } from '../api/client'
import { ErrorState, Spinner } from '../components/Feedback'

export default function Results() {
  const { id } = useParams()
  const { data, isPending, isError, error, refetch } = useQuery({ queryKey: ['results', id], queryFn: () => gameApi.results(id) })

  if (isPending) return <Spinner />
  if (isError) return <ErrorState message={error?.response?.status === 403 ? 'Результаты доступны только ведущему игры' : errorMessage(error)} onRetry={refetch} />

  const { game, leaderboard, questions } = data
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Результаты: {game.quizTitle}</h1>
          <p className="muted">PIN {game.pin} · игроков: {leaderboard.length} · вопросов: {game.questionCount}</p>
        </div>
        <div className="actions">
          <button className="btn btn-primary" onClick={() => gameApi.downloadCsv(game.id)}>Скачать CSV</button>
          <Link className="btn btn-ghost" to="/profile">К истории игр</Link>
        </div>
      </div>

      <section className="card">
        <h2>Итоговая таблица</h2>
        <div className="table-wrap">
          <table className="table" data-testid="results-table">
            <thead><tr><th>#</th><th>Игрок</th><th>Очки</th><th>Верных</th><th>Ответов</th></tr></thead>
            <tbody>
              {leaderboard.map((p) => (
                <tr key={p.id}><td>{p.rank}</td><td>{p.nickname}</td><td>{p.score}</td><td>{p.correct}</td><td>{p.answered}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ marginTop: '1rem' }}>
        <h2>Статистика по вопросам</h2>
        <div className="table-wrap">
          <table className="table" data-testid="question-stats">
            <thead><tr><th>#</th><th>Вопрос</th><th>Правильный ответ</th><th>Верно</th><th>Ср. время</th></tr></thead>
            <tbody>
              {questions.map((q) => (
                <tr key={q.id}>
                  <td>{q.position}</td>
                  <td>{q.text}</td>
                  <td>{q.correctAnswers.join(', ')}</td>
                  <td>
                    <div className="pct"><span className="pct-fill" style={{ width: `${q.percentCorrect}%` }} /></div>
                    {q.percentCorrect}% ({q.correct}/{leaderboard.length})
                  </td>
                  <td>{q.avgTimeMs == null ? '—' : `${(q.avgTimeMs / 1000).toFixed(1)} с`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
