import { Link } from 'react-router-dom'
import { DIFFICULTY, STATUS } from '../constants'

export default function QuizCard({ quiz }) {
  return (
    <li className="card quiz-card">
      <h2>
        <Link to={`/quizzes/${quiz.id}`} className="plain-link">{quiz.title}</Link>
      </h2>
      <p className="muted">{quiz.description || 'Без описания'}</p>
      <div className="chips">
        <span className="chip">{quiz.category}</span>
        <span className={`chip chip-${quiz.difficulty}`}>{DIFFICULTY[quiz.difficulty]}</span>
        <span className="chip">{quiz.questionCount} вопр.</span>
        {quiz.status !== 'published' && <span className="chip chip-status">{STATUS[quiz.status]}</span>}
      </div>
      <small className="muted">Автор: {quiz.owner?.nickname}</small>
    </li>
  )
}
