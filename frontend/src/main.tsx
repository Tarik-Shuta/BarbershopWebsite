import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter as Router } from 'react-router-dom'
// Self-hosted fonts (no request to Google): Medula One for the site's main headings,
// Ubuntu for numerals.
import '@fontsource/medula-one/400.css'
import '@fontsource/ubuntu/400.css'
import '@fontsource/ubuntu/500.css'
import '@fontsource/ubuntu/700.css'
import './index.css'
import 'lenis/dist/lenis.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
        <App />
    </Router>
  </StrictMode>,
)
