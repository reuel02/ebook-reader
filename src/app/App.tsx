import { lazy, Suspense, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { LibraryPage } from '@/features/library/LibraryPage'
import { Message } from '@/ui/Message'
import { getOpenBook } from './lastBook'

const ReaderPage = lazy(() =>
  import('@/features/reader/ReaderPage').then((m) => ({ default: m.ReaderPage })),
)

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<Message>Abrindo…</Message>}>
        <AppRoutes />
      </Suspense>
    </BrowserRouter>
  )
}

function AppRoutes() {
  // Lido uma única vez, ao iniciar: só a abertura do app volta ao último livro.
  const [bookToResume] = useState(getOpenBook)
  const [firstLocation] = useState(useLocation().key)
  const isFirstScreen = useLocation().key === firstLocation

  return (
    <Routes>
      <Route
        path="/"
        element={
          isFirstScreen && bookToResume ? (
            <Navigate to={`/livro/${bookToResume}`} replace />
          ) : (
            <LibraryPage />
          )
        }
      />
      <Route path="/livro/:bookId" element={<ReaderPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
