import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans/index.css';
import '@fontsource-variable/fraunces/index.css';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import '@fontsource-variable/nunito/index.css';
import './styles/base.css';
import './styles/home.css';
import './styles/home-extra.css';
import './styles/modals.css';
import './styles/modals-extra.css';
import './styles/settings.css';
import { App } from './app/App';
import { installLogCapture } from './app/diagnostics';

installLogCapture();

const container = document.getElementById('root');
if (!container) throw new Error('Nook: #root element is missing');

createRoot(container).render(<App />);
