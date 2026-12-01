import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { adminApi, errorMessage, quizApi } from '../api/client'
import { EmptyState, ErrorState, Spinner } from '../components/Feedback'
import { STATUS } from '../constants'
import { useAuth } from '../context/AuthContext'

const fmt = (d) => new Date(d).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'medium' })

function UsersTab() {
  const { user: me } = useAuth()
  const qc = useQueryClient()
  const [error, setError] = useState('')
  const { data, isPending, isError, error: loadError, refetch } = useQuery({ queryKey: ['admin-users'], queryFn: () => adminApi.users({ limit: 100 }) })
  const done = { onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }), onError: (e) => setError(errorMessage(e)) }
  const role = useMutation({ mutationFn: ({ id, value }) => adminApi.setRole(id, value), ...done })
  const block = useMutation({ mutationFn: ({ id, value }) => adminApi.setBlocked(id, value), ...done })
  const remove = useMutation({ mutationFn: (id) => adminApi.removeUser(id), ...done })

  if (isPending) return <Spinner />
  if (isError) return <ErrorState message={errorMessage(loadError)} onRetry={refetch} />
  return (
    <>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="card table-wrap">
        <table className="table" data-testid="users-table">
          <thead><tr><th>ID</th><th>Никнейм</th><th>E-mail</th><th>Роль</th><th>Статус</th><th /></tr></thead>
          <tbody>
            {data.items.map((u) => (
              <tr key={u.id}>
                <td>{u.id}</td>
                <td>{u.nickname}</td>
                <td>{u.email}</td>
                <td>
                  <select aria-label={`Роль ${u.email}`} value={u.role} disabled={u.id === me.id} onChange={(e) => { setError(''); role.mutate({ id: u.id, value: e.target.value }) }}>
                    <option value="user">user</option>
                    <option value="moderator">moderator</option>
                    <option value="admin">admin</option>
                  </select>
                </td>
                <td>{u.isBlocked ? <span className="chip chip-hard">заблокирован</span> : <span className="chip chip-easy">активен</span>}</td>
                <td className="actions">
                  <button className="btn btn-ghost btn-sm" disabled={u.id === me.id} onClick={() => { setError(''); block.mutate({ id: u.id, value: !u.isBlocked }) }}>{u.isBlocked ? 'Разблокировать' : 'Заблокировать'}</button>
                  <button className="btn btn-ghost btn-sm" disabled={u.id === me.id} onClick={() => window.confirm(`Удалить ${u.email}?`) && remove.mutate(u.id)}>Удалить</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function ModerationTab() {
  const qc = useQueryClient()
  const [status, setStatus] = useState('published')
  const [error, setError] = useState('')
  const { data, isPending, isError, error: loadError, refetch } = useQuery({ queryKey: ['admin-quizzes', status], queryFn: () => quizApi.list({ status, limit: 100, sort: 'newest' }) })
  const moderate = useMutation({
    mutationFn: ({ id, value }) => adminApi.moderate(id, value),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-quizzes'] }); qc.invalidateQueries({ queryKey: ['quizzes'] }) },
    onError: (e) => setError(errorMessage(e)),
  })

  return (
    <>
      <div className="filters" style={{ gridTemplateColumns: 'auto' }}>
        <select aria-label="Статус" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="published">Опубликованные</option>
          <option value="hidden">Скрытые модератором</option>
          <option value="draft">Черновики</option>
        </select>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {isPending && <Spinner />}
      {isError && <ErrorState message={errorMessage(loadError)} onRetry={refetch} />}
      {data && !data.items.length && <EmptyState title="Список пуст" />}
      {data && data.items.length > 0 && (
        <div className="card table-wrap">
          <table className="table" data-testid="moderation-table">
            <thead><tr><th>Квиз</th><th>Автор</th><th>Статус</th><th>Вопросов</th><th /></tr></thead>
            <tbody>
              {data.items.map((q) => (
                <tr key={q.id}>
                  <td><Link to={`/quizzes/${q.id}`}>{q.title}</Link></td>
                  <td>{q.owner?.nickname}</td>
                  <td>{STATUS[q.status]}</td>
                  <td>{q.questionCount}</td>
                  <td>
                    {q.status === 'published' && <button className="btn btn-ghost btn-sm" onClick={() => { setError(''); moderate.mutate({ id: q.id, value: 'hidden' }) }}>Скрыть</button>}
                    {q.status === 'hidden' && <button className="btn btn-ghost btn-sm" onClick={() => { setError(''); moderate.mutate({ id: q.id, value: 'published' }) }}>Восстановить</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function SecurityTab() {
  const [event, setEvent] = useState('')
  const { data: events = [] } = useQuery({ queryKey: ['security-events'], queryFn: adminApi.securityEvents })
  const { data, isPending, isError, error, refetch } = useQuery({ queryKey: ['security-log', event], queryFn: () => adminApi.securityLog({ limit: 50, event: event || undefined }) })
  return (
    <>
      <div className="filters" style={{ gridTemplateColumns: 'auto' }}>
        <select aria-label="Тип события" value={event} onChange={(e) => setEvent(e.target.value)}>
          <option value="">Все события</option>
          {events.map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
      </div>
      {isPending && <Spinner />}
      {isError && <ErrorState message={errorMessage(error)} onRetry={refetch} />}
      {data && !data.items.length && <EmptyState title="Событий нет" />}
      {data && data.items.length > 0 && (
        <div className="card table-wrap">
          <table className="table" data-testid="security-table">
            <thead><tr><th>Время</th><th>Событие</th><th>IP</th><th>Запрос</th><th>Пользователь</th></tr></thead>
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id}><td>{fmt(e.createdAt)}</td><td><code>{e.event}</code></td><td>{e.ip}</td><td>{e.method} {e.path}</td><td>{e.userId ?? '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export default function Admin() {
  const { user } = useAuth()
  const isAdmin = user.role === 'admin'
  const [tab, setTab] = useState(isAdmin ? 'users' : 'moderation')
  const tabs = [
    ...(isAdmin ? [['users', 'Пользователи']] : []),
    ['moderation', 'Модерация квизов'],
    ['security', 'Журнал безопасности'],
  ]
  return (
    <>
      <h1>{isAdmin ? 'Администрирование' : 'Модерация'}</h1>
      <div className="tabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={`tab ${tab === key ? 'is-active' : ''}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {tab === 'users' && isAdmin && <UsersTab />}
      {tab === 'moderation' && <ModerationTab />}
      {tab === 'security' && <SecurityTab />}
    </>
  )
}
