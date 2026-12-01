export default function Leaderboard({ rows, youId, limit, title = 'Таблица лидеров' }) {
  const list = limit ? rows.slice(0, limit) : rows
  if (!list.length) return null
  return (
    <section className="card leaderboard" aria-label={title}>
      <h2>{title}</h2>
      <ol>
        {list.map((r) => (
          <li key={r.id} className={r.id === youId ? 'me' : ''} data-testid="leaderboard-row">
            <span className="rank">{r.rank}</span>
            <span className="nick">{r.nickname}{r.id === youId ? ' (вы)' : ''}</span>
            <span className="score">{r.score}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
