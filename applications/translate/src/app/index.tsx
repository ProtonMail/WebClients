import ReactDOM from 'react-dom/client';

import '@proton/polyfill';

import App from './App';
import { initTheme } from './providers/theme';

import './index.scss';

initTheme();

ReactDOM.createRoot(document.querySelector('.app-root')!).render(<App />);
