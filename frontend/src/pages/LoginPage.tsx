import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Icon } from './OutreachPage'

export default function LoginPage() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  if (user) return <Navigate to="/dashboard" replace />

  return (
    <div className="ob-landing">
      <header><Link to="/" className="ob-brand"><span><Icon name="logo" size={21} /></span> Outbox</Link></header>
      <main>
        <h1>Follow through on your job search.</h1>
        <p>Track hiring contacts, schedule outreach, and see who’s due for a follow-up.</p>
        {params.has('error') && <p role="alert">Sign-in failed. Try again or open the demo.</p>}
        <div className="ob-actions">
          <Link to="/demo" className="ob-button ob-primary">Try the demo <Icon name="arrow" size={16} /></Link>
          {import.meta.env.VITE_DEMO_ONLY !== 'true' && <a href="/auth/google" className="ob-button">Continue with Google</a>}
        </div>
      </main>
    </div>
  )
}
