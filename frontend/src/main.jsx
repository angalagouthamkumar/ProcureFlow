import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import './styles/globals.css'
import App from './App'
import { store } from './redux/store'
import { restore } from './services/authService'
document.body.dataset.density = localStorage.getItem('density') || 'regular'
restore()
createRoot(document.getElementById('root')).render(
  <Provider store={store}>
    <App />
  </Provider>,
)
