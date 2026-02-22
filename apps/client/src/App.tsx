import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { CreateVideoPage } from './pages/CreateVideoPage'
import { DashboardPage } from './pages/DashboardPage'
import { FinalPreviewPage } from './pages/FinalPreviewPage'
import { ReviewPage } from './pages/ReviewPage'

export default function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/create" element={<CreateVideoPage />} />
        <Route path="/video/:id/review" element={<ReviewPage />} />
        <Route path="/video/:id/final" element={<FinalPreviewPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  )
}
