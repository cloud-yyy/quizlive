import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { errorMessage, gameApi } from '../api/client'
import { ErrorState, Spinner } from '../components/Feedback'
import { DIFFICULTY, QUESTION_TYPE as TYPE, STATUS } from '../constants'
import { useAuth } from '../context/AuthContext'
import { useQuiz, useQuizMutations } from '../hooks/queries'

export default function QuizDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const { data: quiz, isPending, isError, error, refetch } = useQuiz(id)
  const { remove } = useQuizMutations()
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState('')

  if (isPending) return <Spinner />
  if (isError) {
    const notFound = error?.response?.status === 404
    return <ErrorState message={notFound ? 'Квиз не найден или недоступен' : errorMessage(error)} onRetry={notFound ? undefined : refetch} />
  }

  const canManage = user && (user.id === quiz.ownerId || user.role === 'admin')

  const onLaunch = async () => {
    setLaunching(true)
    setLaunchError('')
    try {
      const game = await gameApi.create(quiz.id)
      navigate(`/host/${game.id}`)
    } catch (err) {
      setLaunchError(errorMessage(err))
      setLaunching(false)
    }
  }

  const onDelete = async () => {
    if (!window.confirm(`Удалить квиз «${quiz.title}»? Это действие нельзя отменить.`)) return
    await remove.mutateAsync(quiz.id)
    navigate('/quizzes')
  }

  return (
    <article>
      <div className="page-head">
        <div>
          <h1 data-testid="quiz-title">{quiz.title}</h1>
          <div className="chips">
            <span className="chip">{quiz.category}</span>
            <span className={`chip chip-${quiz.difficulty}`}>{DIFFICULTY[quiz.difficulty]}</span>
            <span className="chip chip-status">{STATUS[quiz.status]}</span>
            <span className="chip">{quiz.isPublic ? 'Публичный' : 'По ссылке'}</span>
          </div>
        </div>
        <div className="actions">
          {user && quiz.status === 'published' && (
            <button className="btn btn-primary" onClick={onLaunch} disabled={launching}>▶ Запустить игру</button>
          )}
          {canManage && <Link className="btn btn-ghost" to={`/quizzes/${quiz.id}/edit`}>Редактировать</Link>}
          {canManage && (
            <button className="btn btn-danger" onClick={onDelete} disabled={remove.isPending}>Удалить</button>
          )}
        </div>
      </div>
      <p className="lead">{quiz.description || 'Описание не указано.'}</p>
      <p className="muted">Автор: {quiz.owner?.nickname} · Вопросов: {quiz.questions.length}</p>
      {launchError && <p className="form-error" role="alert">{launchError}</p>}
      {remove.isError && <p className="form-error" role="alert">{errorMessage(remove.error)}</p>}

      <h2 className="section-title">Вопросы</h2>
      {!quiz.questions.length && <p className="muted">В этом квизе пока нет вопросов.</p>}
      <ol className="questions">
        {quiz.questions.map((q) => (
          <li key={q.id} className="card question">
            <div className="question-head">
              <b>{q.text}</b>
              <span className="muted">{TYPE[q.type]} · {q.timeLimitSec} с · {q.points} очк.</span>
            </div>
            <ul className="options">
              {q.options.map((o) => (
                <li key={o.id} className={o.isCorrect ? 'correct' : ''}>
                  {o.isCorrect !== undefined && <span aria-label={o.isCorrect ? 'верный ответ' : 'неверный ответ'}>{o.isCorrect ? '✓' : '·'}</span>} {o.text}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </article>
  )
}
