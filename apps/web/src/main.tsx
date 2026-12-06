import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { installDevErrorListeners } from './core/api/dev-error-reporter';
import './styles/globals.css';

installDevErrorListeners();

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root was not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
