import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { Snow } from './components/Snow';
import { takeRecoveryFromUrl } from './lib/supabase';
import { captureInstallPrompt } from './lib/install';
import './styles.css';
import './modules/modules.css';

// A password-reset link lands as a token fragment; grab it before the router
// (which owns the hash) gets a chance to rewrite the URL.
takeRecoveryFromUrl();

// The browser offers "install this app" once, early: keep it for the Install
// RITHI dialog (FRS-307).
captureInstallPrompt();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    {/* Holiday snow, off by itself after 2 January (components/Snow.tsx). */}
    <Snow />
  </React.StrictMode>,
);
