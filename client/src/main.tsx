import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import './styles.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)

// Lets browsers offer "Install app". Not needed inside the desktop app.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !navigator.userAgent.includes('Electron'))
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
