import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Spinner } from './components/Feedback'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'

// Optimization: route-based code splitting — every page is its own chunk,
// downloaded only when the user first navigates to it.
const Home = lazy(() => import('./pages/Home'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const Quizzes = lazy(() => import('./pages/Quizzes'))
const QuizDetail = lazy(() => import('./pages/QuizDetail'))
const QuizEditor = lazy(() => import('./pages/QuizEditor'))

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="quizzes" element={<Quizzes />} />
          <Route path="quizzes/new" element={<ProtectedRoute><QuizEditor /></ProtectedRoute>} />
          <Route path="quizzes/:id" element={<QuizDetail />} />
          <Route path="quizzes/:id/edit" element={<ProtectedRoute><QuizEditor /></ProtectedRoute>} />
          <Route path="*" element={<p className="state">Страница не найдена</p>} />
        </Route>
      </Routes>
    </Suspense>
  )
}
