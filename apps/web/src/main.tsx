import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from './router';
import '@xyflow/react/dist/style.css';
import './i18n';
import './styles.css';
import { App } from './App';
import { ToastProvider } from './ui';

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><RouterProvider><ToastProvider><App /></ToastProvider></RouterProvider></React.StrictMode>);
