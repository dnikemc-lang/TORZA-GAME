import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Erreur inattendue lors du rendu du jeu.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Kwadjo runtime error:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-[#0e0b09] p-6 text-[#f4efe6]">
          <div className="max-w-md rounded-xl border border-[#b45309] bg-[#1a120d] p-6 text-center shadow-2xl">
            <h1 className="font-display text-xl font-bold text-[#f5c45e]">
              Kwadjo : L’Ombre des Pandals
            </h1>
            <p className="mt-2 text-sm text-[#d6c9b8]">
              Une erreur est survenue pendant l’affichage du jeu.
            </p>
            <p className="mt-3 rounded border border-[#7f1d1d] bg-[#2a1412] px-3 py-2 text-xs text-[#fca5a5]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-md bg-[#d97706] px-4 py-2 text-sm font-bold text-[#120b06] cursor-pointer"
            >
              Recharger la page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
