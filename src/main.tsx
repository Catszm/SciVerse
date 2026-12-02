import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { ThemeProvider } from './theme/ThemeProvider';
import './styles.css';
import { AuthProvider } from './auth/AuthProvider';
import { InstallationGate } from './setup/InstallationGate';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider><InstallationGate><App /></InstallationGate></AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
