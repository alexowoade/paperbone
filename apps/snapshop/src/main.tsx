import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { StorefrontView } from './StorefrontView.tsx';
import { isViewerPage } from './utils/storefront.js';

// One build serves both origins. The viewer origin only ever shows a buyer's storefront.
const root = createRoot(document.getElementById('root')!);
root.render(isViewerPage(window.location) ? <StorefrontView /> : <App />);
