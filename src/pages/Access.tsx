import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { rpc, tokens } from '../lib/supabase'
import { ErrorNote, Header, Spinner } from '../components/ui'

// /access/:code#token — re-opens a participant's seat on this device.
export default function Access() {
  const code = useParams().code!.toUpperCase()
  const nav = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [token] = useState(() => location.hash.slice(1))

  useEffect(() => {
    if (!token) return setError('This link is missing its secret part. Copy the whole private link.')
    history.replaceState(null, '', location.pathname) // keep the token out of the address bar
    rpc('claim_access', { p_code: code, p_token: token })
      .then(() => { tokens.set(code, token); nav(`/room/${code}`, { replace: true }) })
      .catch((e) => setError(e.message))
  }, [code, nav, token])

  return (
    <>
      <Header />
      <main className="relative z-10 mx-auto max-w-md px-4 pt-8">
        {error ? <ErrorNote error={error} /> : <Spinner text="Unlocking your seat in the circle…" />}
      </main>
    </>
  )
}
