import { useReducer } from 'react'

const TF_OPTIONS = [{ text: 'Верно', isCorrect: true }, { text: 'Неверно', isCorrect: false }]

const emptyQuestion = () => ({
  text: '',
  type: 'single',
  timeLimitSec: 20,
  points: 1000,
  options: [{ text: '', isCorrect: true }, { text: '', isCorrect: false }],
})

function reducer(state, action) {
  switch (action.type) {
    case 'field':
      return { ...state, [action.name]: action.value }
    case 'type': {
      if (action.value === 'truefalse') return { ...state, type: 'truefalse', options: TF_OPTIONS.map((o) => ({ ...o })) }
      let options = state.options
      if (state.type === 'truefalse') options = [{ text: '', isCorrect: true }, { text: '', isCorrect: false }]
      if (action.value === 'single') {
        const first = options.findIndex((o) => o.isCorrect)
        options = options.map((o, i) => ({ ...o, isCorrect: i === (first < 0 ? 0 : first) }))
      }
      return { ...state, type: action.value, options }
    }
    case 'optionText':
      return { ...state, options: state.options.map((o, i) => (i === action.index ? { ...o, text: action.value } : o)) }
    case 'optionCorrect':
      return {
        ...state,
        options: state.options.map((o, i) => {
          if (state.type === 'multiple') return i === action.index ? { ...o, isCorrect: !o.isCorrect } : o
          return { ...o, isCorrect: i === action.index }
        }),
      }
    case 'addOption':
      return state.options.length >= 6 ? state : { ...state, options: [...state.options, { text: '', isCorrect: false }] }
    case 'removeOption':
      return state.options.length <= 2 ? state : { ...state, options: state.options.filter((_, i) => i !== action.index) }
    default:
      return state
  }
}

/** Create / edit one question (useReducer keeps the options logic in one place). */
export default function QuestionForm({ initial, onSave, onCancel, saving, error }) {
  const [q, dispatch] = useReducer(reducer, initial || emptyQuestion())
  const isTF = q.type === 'truefalse'

  const submit = (e) => {
    e.preventDefault()
    onSave({
      text: q.text.trim(),
      type: q.type,
      timeLimitSec: Number(q.timeLimitSec),
      points: Number(q.points),
      options: q.options.map((o) => ({ text: o.text.trim(), isCorrect: !!o.isCorrect })),
    })
  }

  return (
    <form className="card form question-form" onSubmit={submit} aria-label="Форма вопроса">
      <label>
        Текст вопроса
        <input name="questionText" required minLength={3} maxLength={300} value={q.text} onChange={(e) => dispatch({ type: 'field', name: 'text', value: e.target.value })} />
      </label>
      <div className="row">
        <label>
          Тип
          <select value={q.type} onChange={(e) => dispatch({ type: 'type', value: e.target.value })}>
            <option value="single">Один правильный ответ</option>
            <option value="multiple">Несколько правильных</option>
            <option value="truefalse">Верно / неверно</option>
          </select>
        </label>
        <label>
          Время, сек
          <input type="number" min={5} max={120} value={q.timeLimitSec} onChange={(e) => dispatch({ type: 'field', name: 'timeLimitSec', value: e.target.value })} />
        </label>
        <label>
          Очки
          <input type="number" min={100} max={5000} step={100} value={q.points} onChange={(e) => dispatch({ type: 'field', name: 'points', value: e.target.value })} />
        </label>
      </div>

      <fieldset className="options-editor">
        <legend>Варианты ответа ({q.type === 'multiple' ? 'отметьте все верные' : 'отметьте верный'})</legend>
        {q.options.map((o, i) => (
          <div className="option-row" key={i}>
            <input
              type={q.type === 'multiple' ? 'checkbox' : 'radio'}
              name="correct"
              checked={o.isCorrect}
              onChange={() => dispatch({ type: 'optionCorrect', index: i })}
              aria-label={`Вариант ${i + 1} верный`}
            />
            <input
              placeholder={`Вариант ${i + 1}`}
              aria-label={`Текст варианта ${i + 1}`}
              required
              maxLength={200}
              readOnly={isTF}
              value={o.text}
              onChange={(e) => dispatch({ type: 'optionText', index: i, value: e.target.value })}
            />
            {!isTF && (
              <button type="button" className="btn btn-ghost btn-sm" disabled={q.options.length <= 2} onClick={() => dispatch({ type: 'removeOption', index: i })} aria-label={`Удалить вариант ${i + 1}`}>
                ✕
              </button>
            )}
          </div>
        ))}
        {!isTF && q.options.length < 6 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => dispatch({ type: 'addOption' })}>+ Добавить вариант</button>
        )}
      </fieldset>

      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="actions">
        <button className="btn btn-primary" disabled={saving}>{saving ? 'Сохраняем…' : 'Сохранить вопрос'}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Отмена</button>
      </div>
    </form>
  )
}
