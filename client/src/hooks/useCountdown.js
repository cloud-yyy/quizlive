import { useEffect, useState } from 'react'

/** Milliseconds left until `deadline` (a Date.now()-based timestamp), refreshed every 100 ms. */
export default function useCountdown(deadline) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!deadline) return undefined
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [deadline])
  return deadline ? Math.max(0, deadline - now) : 0
}
