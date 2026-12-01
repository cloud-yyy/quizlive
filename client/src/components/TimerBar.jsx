import useCountdown from '../hooks/useCountdown'

export default function TimerBar({ deadline, durationMs }) {
  const left = useCountdown(deadline)
  const pct = durationMs ? Math.min(100, (left / durationMs) * 100) : 0
  return (
    <div className="timer" role="timer" aria-label="Оставшееся время">
      <div className="timer-bar"><div className="timer-fill" style={{ width: `${pct}%` }} /></div>
      <span className="timer-text" data-testid="timer">{Math.ceil(left / 1000)} с</span>
    </div>
  )
}
