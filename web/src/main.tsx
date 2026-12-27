import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { MockRepository } from './data/mock-repository.js';
import './styles/tokens.css';
import './styles/app.css';

declare const __APP_VERSION__: string;

const repository = new MockRepository();
const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.2.0';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App repository={repository} appVersion={appVersion} />
  </StrictMode>,
);
