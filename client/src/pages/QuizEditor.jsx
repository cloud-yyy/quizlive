import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { ErrorState, Spinner } from '../components/Feedback'
import QuestionForm from '../components/QuestionForm'
import { useQuiz, useQuizMutations } from '../hooks/queries'

const EMPTY = { title: '', description: '', category: 'general', difficulty: 'medium', isPublic: true }

/** One page for both "create quiz" (/quizzes/new) and "edit quiz" (/quizzes/:id/edit). */
export default function QuizEditor() {
  const { id } = useParams()
  const isNew = !id
  const navigate = useNavigate()
  const { data: quiz, isPending, isError, error, refetch } = useQuiz(id)
  const m = useQuizMutations()

  const [form, setForm] = useState(EMPTY)
  const [formError, setFormError] = useState('')
  const [saved, setSaved] = useState(false)
  const [editing, setEditing] = useState(null) // null | 'new' | question id
  const [qError, setQError] = useState('')

  // Copy the loaded quiz into the form whenever a new version arrives from the server
  // (state adjusted during render instead of an effect: no extra render pass).
  const [syncedQuiz, setSyncedQuiz] = useState(null)
  if (quiz && quiz !== syncedQuiz) {
    setSyncedQuiz(quiz)
    setForm({ title: quiz.title, description: quiz.description, category: quiz.category, difficulty: quiz.difficulty, isPublic: quiz.isPublic })
  }

  if (!isNew && isPending) return <Spinner />
  if (!isNew && isError) return <ErrorState message={errorMessage(error)} onRetry={refetch} />

  const set = (name) => (e) => {
    setSaved(false)
    setForm({ ...form, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  }

  const saveQuiz = async (e) => {
    e.preventDefault()
    setFormError('')
    try {
      const body = { ...form, title: form.title.trim(), description: form.description.trim(), category: form.category.trim() }
      if (isNew) {
        const created = await m.create.mutateAsync(body)
        navigate(`/quizzes/${created.id}/edit`, { replace: true })
      } else {
        await m.update.mutateAsync({ id, body })
        setSaved(true)
      }
    } catch (err) {
      setFormError(errorMessage(err))
    }
  }

  const saveQuestion = async (body) => {
    setQError('')
    try {
      if (editing === 'new') await m.addQuestion.mutateAsync({ quizId: id, body })
      else await m.updateQuestion.mutateAsync({ id: editing, body })
      setEditing(null)
      setFormError('')
    } catch (err) {
      setQError(errorMessage(err))
    }
  }

  const deleteQuestion = async (qid) => {
    if (!window.confirm('Удалить вопрос?')) return
    try {
      await m.removeQuestion.mutateAsync(qid)
    } catch (err) {
      setQError(errorMessage(err))
    }
  }

  const setStatus = async (status) => {
    setFormError('')
    try {
      await m.update.mutateAsync({ id, body: { status } })
    } catch (err) {
      setFormError(errorMessage(err))
    }
  }

  return (
    <>
      <h1>{isNew ? 'Новый квиз' : 'Редактирование квиза'}</h1>
      <form className="card form" onSubmit={saveQuiz} aria-label="Форма квиза">
        <label>
          Название
          <input name="title" required minLength={3} maxLength={120} value={form.title} onChange={set('title')} />
        </label>
        <label>
          Описание
          <textarea name="description" rows={3} maxLength={1000} value={form.description} onChange={set('description')} />
        </label>
        <div className="row">
          <label>
            Категория
            <input name="category" required minLength={2} maxLength={40} value={form.category} onChange={set('category')} />
          </label>
          <label>
            Сложность
            <select name="difficulty" value={form.difficulty} onChange={set('difficulty')}>
              <option value="easy">Легко</option>
              <option value="medium">Средне</option>
              <option value="hard">Сложно</option>
            </select>
          </label>
        </div>
        <label className="check">
          <input type="checkbox" name="isPublic" checked={form.isPublic} onChange={set('isPublic')} />
          Публичный (виден в библиотеке после публикации)
        </label>
        {formError && <p className="form-error" role="alert">{formError}</p>}
        {saved && <p className="form-ok" role="status">Сохранено</p>}
        <div className="actions">
          <button className="btn btn-primary" disabled={m.create.isPending || m.update.isPending}>
            {isNew ? 'Создать и добавить вопросы' : 'Сохранить'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate(isNew ? '/quizzes' : `/quizzes/${id}`)}>
            {isNew ? 'Отмена' : 'К квизу'}
          </button>
        </div>
      </form>

      {!isNew && quiz && (
        <section aria-label="Вопросы квиза">
          <div className="page-head">
            <h2 className="section-title">Вопросы ({quiz.questions.length})</h2>
            <div className="actions">
              {quiz.status !== 'published' && quiz.status !== 'hidden' && (
                <button className="btn btn-primary" onClick={() => setStatus('published')} disabled={m.update.isPending}>Опубликовать</button>
              )}
              {quiz.status === 'published' && (
                <button className="btn btn-ghost" onClick={() => setStatus('draft')} disabled={m.update.isPending}>Снять с публикации</button>
              )}
              <span className="chip chip-status" data-testid="quiz-status">{quiz.status}</span>
            </div>
          </div>

          <ol className="questions">
            {quiz.questions.map((q) => (
              <li key={q.id}>
                {editing === q.id ? (
                  <QuestionForm initial={{ text: q.text, type: q.type, timeLimitSec: q.timeLimitSec, points: q.points, options: q.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })) }} onSave={saveQuestion} onCancel={() => setEditing(null)} saving={m.updateQuestion.isPending} error={qError} />
                ) : (
                  <div className="card question">
                    <div className="question-head">
                      <b>{q.text}</b>
                      <span className="actions">
                        <button className="btn btn-ghost btn-sm" onClick={() => { setQError(''); setEditing(q.id) }}>Изменить</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => deleteQuestion(q.id)}>Удалить</button>
                      </span>
                    </div>
                    <ul className="options">
                      {q.options.map((o) => (
                        <li key={o.id} className={o.isCorrect ? 'correct' : ''}>{o.isCorrect ? '✓' : '·'} {o.text}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ol>
          {qError && editing === null && <p className="form-error" role="alert">{qError}</p>}
          {editing === 'new' ? (
            <QuestionForm onSave={saveQuestion} onCancel={() => setEditing(null)} saving={m.addQuestion.isPending} error={qError} />
          ) : (
            <button className="btn btn-primary" onClick={() => { setQError(''); setEditing('new') }}>+ Добавить вопрос</button>
          )}
        </section>
      )}
    </>
  )
}
