import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './index.css'
import { CrashGuard, Sleigh, Toaster } from './components/ui'
import { PageMagic, SantaDrop, SkySanta, TouchSnow } from './components/Magic'
import { InstallPrompt } from './components/Install'
import Home from './pages/Home'
import CreateRoom from './pages/CreateRoom'
import JoinRoom from './pages/JoinRoom'
import Access from './pages/Access'
import RoomPage from './pages/Room'

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <SkySanta />
    <TouchSnow />
    <SantaDrop />
    <PageMagic />
    <Sleigh />
    <Toaster />
    <InstallPrompt />
    <CrashGuard>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/create" element={<CreateRoom />} />
      <Route path="/join/:code" element={<JoinRoom />} />
      <Route path="/access/:code" element={<Access />} />
      <Route path="/room/:code" element={<RoomPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </CrashGuard>
  </BrowserRouter>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
