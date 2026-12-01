import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { errorMessage, gameApi } from '../api/client'
import { useAuth } from '../context/AuthContext'

export default function Join() {
  const [params] = useSearchParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [pin, setPin] = useState((params.get('pin') || '').replace(/\D/g, '').slice(0, 6))
  const [nickname, setNickname] = useState(user?.nickname || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const onSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await gameApi.pinInfo(pin) // fail fast with a readable message when the PIN is wrong
      navigate(`/play/${pin}`, { state: { nickname: nickname.trim() } })
    } catch (err) {
      setError(err?.response?.status === 404 ? 'Игра с таким PIN не найдена' : errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card auth-card">
      <h1>Войти в игру</h1>
      <form className="form" onSubmit={onSubmit}>
        <label>
          PIN-код
          <input name="pin" inputMode="numeric" autoComplete="off" pattern="\d{6}" maxLength={6} required value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="pin-input" />
        </label>
        <label>
          Никнейм
          <input name="nickname" required minLength={2} maxLength={20} value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-lg" disabled={busy || pin.length !== 6}>{busy ? 'Проверяем…' : 'Войти'}</button>
      </form>
      <p className="muted">Аккаунт не нужен — достаточно PIN-кода от ведущего.</p>
    </section>
  )
}
