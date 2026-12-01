import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ScheduleViewer } from './ScheduleViewer.tsx';
import { isViewerPage } from './utils/share.js';

// One build serves both origins. The viewer origin only ever shows a shared, read-only schedule.
const root = createRoot(document.getElementById('root')!);
root.render(isViewerPage(window.location) ? <ScheduleViewer /> : <App />);