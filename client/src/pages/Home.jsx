import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { quizApi } from '../api/client'

export default function Home() {
  const { data: stats } = useQuery({ queryKey: ['stats'], queryFn: quizApi.stats, staleTime: 60_000 })

  return (
    <>
      <section className="hero">
        <h1>Викторины в реальном времени</h1>
        <p>Создавайте квизы, запускайте игру по PIN-коду и смотрите, как таблица лидеров обновляется на глазах.</p>
        <div className="hero-actions">
          <Link to="/join" className="btn btn-primary btn-lg">Войти по PIN</Link>
          <Link to="/quizzes" className="btn btn-ghost btn-lg">Открыть библиотеку</Link>
        </div>
      </section>
      {stats && (
        <section className="stats" aria-label="Статистика">
          <div className="stat"><b>{stats.total}</b><span>квизов</span></div>
          <div className="stat"><b>{stats.totalQuestions}</b><span>вопросов</span></div>
          <div className="stat"><b>{stats.byCategory.length}</b><span>категорий</span></div>
        </section>
      )}
    </>
  )
}
