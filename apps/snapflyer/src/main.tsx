import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { EventViewer } from './EventViewer.tsx';
import { isViewerPage } from './utils/share.js';

// One build serves both origins. The viewer origin only ever shows a guest's event page.
const root = createRoot(document.getElementById('root')!);
root.render(isViewerPage(window.location) ? <EventViewer /> : <App />);
