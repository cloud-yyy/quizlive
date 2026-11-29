import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { EmptyState, ErrorState, Spinner } from '../components/Feedback'
import QuizCard from '../components/QuizCard'
import { useAuth } from '../context/AuthContext'
import useDebouncedValue from '../hooks/useDebouncedValue'
import { useCategories, useQuizzes } from '../hooks/queries'

const PAGE_SIZE = 12

export default function Quizzes() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(params.get('q') || '')

  // Optimization: debounce — the API is queried 400 ms after the user stops typing.
  const q = useDebouncedValue(text.trim(), 400)

  useEffect(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (q) next.set('q', q)
        else next.delete('q')
        if ((prev.get('q') || '') !== q) next.delete('page')
        return next
      },
      { replace: true },
    )
  }, [q, setParams])

  const filters = {
    q: params.get('q') || undefined,
    category: params.get('category') || undefined,
    difficulty: params.get('difficulty') || undefined,
    sort: params.get('sort') || 'newest',
    mine: params.get('mine') === 'true' && user ? true : undefined,
    page: Number(params.get('page')) || 1,
    limit: PAGE_SIZE,
  }

  const { data, isPending, isError, error, refetch, isFetching } = useQuizzes(filters)
  const { data: categories = [] } = useCategories()

  const setParam = (key, value) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (value) next.set(key, value)
      else next.delete(key)
      if (key !== 'page') next.delete('page')
      return next
    })

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <>
      <div className="page-head">
        <h1>Библиотека квизов</h1>
        {user && <Link className="btn btn-primary" to="/quizzes/new">+ Создать квиз</Link>}
      </div>

      <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <input
          type="search"
          placeholder="Поиск по названию и описанию…"
          aria-label="Поиск"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <select aria-label="Категория" value={params.get('category') || ''} onChange={(e) => setParam('category', e.target.value)}>
          <option value="">Все категории</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select aria-label="Сложность" value={params.get('difficulty') || ''} onChange={(e) => setParam('difficulty', e.target.value)}>
          <option value="">Любая сложность</option>
          <option value="easy">Легко</option>
          <option value="medium">Средне</option>
          <option value="hard">Сложно</option>
        </select>
        <select aria-label="Сортировка" value={filters.sort} onChange={(e) => setParam('sort', e.target.value === 'newest' ? '' : e.target.value)}>
          <option value="newest">Сначала новые</option>
          <option value="oldest">Сначала старые</option>
          <option value="title">По названию</option>
          <option value="questions">По числу вопросов</option>
        </select>
        {user && (
          <label className="check">
            <input type="checkbox" checked={!!filters.mine} onChange={(e) => setParam('mine', e.target.checked ? 'true' : '')} />
            Только мои
          </label>
        )}
      </form>

      {isPending && <Spinner />}
      {isError && <ErrorState message={errorMessage(error)} onRetry={refetch} />}
      {data && !data.items.length && <EmptyState title="Ничего не найдено">Попробуйте изменить фильтры.</EmptyState>}
      {data && data.items.length > 0 && (
        <>
          <ul className={`grid ${isFetching ? 'is-fetching' : ''}`} aria-label="Список квизов" aria-busy={isFetching}>
            {data.items.map((quiz) => (
              <QuizCard key={quiz.id} quiz={quiz} />
            ))}
          </ul>
          {totalPages > 1 && (
            <nav className="pager" aria-label="Страницы">
              <button className="btn btn-ghost btn-sm" disabled={filters.page <= 1} onClick={() => setParam('page', String(filters.page - 1))}>← Назад</button>
              <span>Страница {filters.page} из {totalPages}</span>
              <button className="btn btn-ghost btn-sm" disabled={filters.page >= totalPages} onClick={() => setParam('page', String(filters.page + 1))}>Вперёд →</button>
            </nav>
          )}
        </>
      )}
    </>
  )
}
