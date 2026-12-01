import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { errorMessage, gameApi } from '../api/client'
import { ErrorState, Spinner } from '../components/Feedback'
import { useAuth } from '../context/AuthContext'

const ROLE = { user: 'Пользователь', moderator: 'Модератор', admin: 'Администратор' }
const fmt = (d) => new Date(d).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })

export default function Profile() {
  const { user } = useAuth()
  const { data, isPending, isError, error, refetch } = useQuery({ queryKey: ['history', user?.id], queryFn: gameApi.history })

  return (
    <>
      <h1>Профиль</h1>
      <section className="card profile">
        <div className="avatar" aria-hidden="true">{user.nickname.slice(0, 1).toUpperCase()}</div>
        <div>
          <h2 data-testid="profile-nickname">{user.nickname}</h2>
          <p className="muted">{user.email} · {ROLE[user.role]}</p>
        </div>
      </section>

      {isPending && <Spinner />}
      {isError && <ErrorState message={errorMessage(error)} onRetry={refetch} />}
      {data && (
        <>
          <section className="stats" aria-label="Статистика">
            <div className="stat"><b data-testid="stat-played">{data.totals.played}</b><span>игр сыграно</span></div>
            <div className="stat"><b data-testid="stat-wins">{data.totals.wins}</b><span>побед</span></div>
            <div className="stat"><b>{data.totals.bestScore}</b><span>лучший счёт</span></div>
            <div className="stat"><b data-testid="stat-hosted">{data.totals.hosted}</b><span>игр проведено</span></div>
          </section>

          <h2 className="section-title">История игр</h2>
          {!data.items.length ? (
            <p className="muted">Пока нет сыгранных игр. <Link to="/join">Войти по PIN</Link> или <Link to="/quizzes">запустить квиз</Link>.</p>
          ) : (
            <div className="card table-wrap">
              <table className="table" data-testid="history-table">
                <thead><tr><th>Дата</th><th>Квиз</th><th>Роль</th><th>Итог</th><th /></tr></thead>
                <tbody>
                  {data.items.map((g) => (
                    <tr key={`${g.role}-${g.gameId}`}>
                      <td>{fmt(g.playedAt)}</td>
                      <td>{g.quizTitle}</td>
                      <td>{g.role === 'host' ? 'Ведущий' : 'Игрок'}</td>
                      <td>{g.role === 'host' ? `${g.players} игроков` : g.rank ? `${g.rank} место · ${g.score} очк.` : '—'}</td>
                      <td>{g.role === 'host' && g.status === 'finished' && <Link to={`/games/${g.gameId}/results`}>Результаты</Link>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  )
}
