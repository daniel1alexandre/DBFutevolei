import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

const AdminApp = lazy(() => import('./admin/AdminApp.jsx'))
const PublicApp = lazy(() => import('./public/PublicApp.jsx'))
const isAdmin = /^\/admin(\/|$)/.test(window.location.pathname)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-amber-400 font-bold">Carregando...</div>}>
      {isAdmin ? <AdminApp /> : <PublicApp />}
    </Suspense>
  </StrictMode>,
)
