/**
 * main.tsx — Application entry point.
 *
 * This is the file that Vite loads as the module entry (referenced in index.html).
 * It creates the React root, mounts the App component into the #root div,
 * and wraps everything in StrictMode for development warnings.
 *
 * The global CSS (index.css) is imported here so it applies before any
 * component renders — this includes the JARVIS theme variables, reset
 * styles, scrollbar customization, and animation keyframes.
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'    // Global JARVIS theme styles (must load first)
import App from './App.tsx'

// Mount the React app into the #root div defined in index.html
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
