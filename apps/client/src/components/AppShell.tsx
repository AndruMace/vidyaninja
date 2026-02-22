import { Link, NavLink } from 'react-router-dom'
import type { ReactNode } from 'react'

function linkClass(isActive: boolean): string {
  return [
    'rounded-lg px-3 py-2 text-sm transition',
    isActive ? 'bg-blue-500/25 text-blue-100' : 'text-slate-300 hover:bg-white/5',
  ].join(' ')
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border/80 bg-ink/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="text-lg font-semibold tracking-wide text-slate-100">
            Modular AI Shorts Studio
          </Link>
          <nav className="flex items-center gap-2">
            <NavLink to="/" className={({ isActive }) => linkClass(isActive)}>
              Dashboard
            </NavLink>
            <NavLink to="/create" className={({ isActive }) => linkClass(isActive)}>
              Create
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  )
}
