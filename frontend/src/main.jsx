import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/style.css';

const ApiDocs = React.lazy(() => import('./components/ApiDocs'));
const isApiDocs = window.location.pathname.replace(/\/+$/, '') === '/api-docs';
const page = isApiDocs
  ? <React.Suspense fallback={<main className="api-docs-page">Loading API documentation…</main>}><ApiDocs /></React.Suspense>
  : <App />;

createRoot(document.getElementById('root')).render(<React.StrictMode>{page}</React.StrictMode>);
