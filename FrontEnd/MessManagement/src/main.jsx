import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { setupAxiosAuth } from './utils/api.js'

// Attach the JWT to every axios request + handle 401 session expiry globally.
setupAxiosAuth()

// Numeric fields are typing-only app-wide (Quantity, Rate, Amount,
// headcount, attendance counts, ...): the spinner arrows are hidden in
// index.css, and here the remaining stepping gestures — ArrowUp/
// ArrowDown keys and mouse-wheel over a focused number input — are
// stopped so values only change by typing. Text inputs (Autocomplete,
// date pickers) and caret keys (Left/Right/Home/End) are untouched.
const isFocusedNumberInput = (target) =>
  target instanceof HTMLInputElement && target.type === 'number' && target === document.activeElement

document.addEventListener('keydown', (event) => {
  if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && isFocusedNumberInput(event.target)) {
    event.preventDefault()
  }
})

document.addEventListener(
  'wheel',
  (event) => {
    if (isFocusedNumberInput(event.target)) {
      event.preventDefault()
      event.target.blur()
    }
  },
  { passive: false }
)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
