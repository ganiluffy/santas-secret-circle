import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Download, X } from 'lucide-react'

// Chrome/Edge/Samsung on Android fire this when the app can be installed; keep it for our own button.
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let deferred: InstallEvent | null = null
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent; dispatchEvent(new Event('ssc:installable')) })

const KEY = 'ssc:install-later'
const ua = navigator.userAgent
const ios = /iPhone|iPad|iPod/.test(ua)
const android = /Android/.test(ua)
const inApp = /WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Snapchat|Line\//i.test(ua) // can't install from inside these
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const snoozed = () => Date.now() - Number(localStorage.getItem(KEY) ?? 0) < 3 * 864e5

/** "Get the app" card for phones: real Install button where the browser allows it, otherwise the steps. */
export function InstallPrompt() {
  const [show, setShow] = useState(false)
  const [, rerender] = useState(0)
  const inRoom = useLocation().pathname.startsWith('/room') // room pages have a bottom tab bar on phones
  useEffect(() => {
    if (installed() || snoozed() || !(ios || android)) return
    const t = setTimeout(() => setShow(true), 6000) // after Santa's gift drop
    const ready = () => rerender((n) => n + 1)
    const done = () => setShow(false)
    addEventListener('ssc:installable', ready)
    addEventListener('appinstalled', done)
    return () => { clearTimeout(t); removeEventListener('ssc:installable', ready); removeEventListener('appinstalled', done) }
  }, [])

  const later = () => { localStorage.setItem(KEY, String(Date.now())); setShow(false) }
  const install = async () => {
    if (!deferred) return
    await deferred.prompt()
    const { outcome } = await deferred.userChoice
    deferred = null
    if (outcome === 'accepted') setShow(false); else later()
  }

  const steps = inApp
    ? ios ? <>Tap <b>⋯</b> or <b>Share</b> → <b>Open in Safari</b>, then <b>Share ⎋</b> → <b>Add to Home Screen</b>.</>
          : <>Tap <b>⋮</b> → <b>Open in Chrome</b>, then <b>⋮</b> → <b>Add to Home screen</b>.</>
    : ios ? <>Tap <b>Share ⎋</b> at the bottom of Safari, then <b>Add to Home Screen</b> ➕</>
          : <>Tap <b>⋮</b> in the browser menu, then <b>Install app</b> or <b>Add to Home screen</b>.</>

  return (
    <AnimatePresence>
      {show && (
        <motion.div role="dialog" aria-label="Install Santa's Secret Circle"
          initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 120, opacity: 0 }}
          className={`card fixed inset-x-3 ${inRoom ? 'bottom-20' : 'bottom-4'} z-50 mx-auto max-w-md border-gold/40 bg-white/95 p-4 shadow-2xl`}>
          <button onClick={later} aria-label="Not now" className="absolute right-2 top-2 rounded-full p-1.5 text-snow/50 hover:bg-mist"><X className="h-4 w-4" /></button>
          <div className="flex items-center gap-3 pr-6">
            <img src="/icon-192.png" alt="" className="h-12 w-12 shrink-0 rounded-xl shadow" />
            <div>
              <p className="h-display text-lg leading-tight">Get the app 🎄</p>
              <p className="text-xs text-snow/70">Open your Secret Santa straight from your home screen — no app store needed.</p>
            </div>
          </div>
          {deferred && !inApp ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className="btn-ghost min-h-10 py-2 text-sm" onClick={later}>Not now</button>
              <button className="btn-berry min-h-10 py-2 text-sm" onClick={install}><Download className="h-4 w-4" />Install</button>
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-mist px-3 py-2 text-sm">{steps}</p>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
