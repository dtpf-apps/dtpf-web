// First: what breaks while the rest loads has to be reported too.
import 'utils/startReporting';
import { createRoot } from 'react-dom/client';
import 'styles/portfolio.css';
import 'utils/i18n';
import App from './App';
import { registerServiceWorker } from './serviceWorkerRegistration';
import { removePrerendered } from 'utils/removePrerendered';

removePrerendered();
createRoot(document.getElementById('root')!).render(<App />);

registerServiceWorker();
