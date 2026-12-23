import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface BoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled visually via fallback state
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-[#070B1A] text-slate-100 p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-violet-500/30 bg-[#0D122C] p-6 space-y-3 shadow-xl">
            <h1 className="font-display text-xl font-bold text-white">MAX AI</h1>
            <p className="text-sm text-slate-300">
              RoboBuddy AI ran into a display error and needs a quick reload.
            </p>
            {this.state.message && (
              <p className="text-xs text-amber-300 break-words">{this.state.message}</p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors"
            >
              Reload MAX AI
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
  </AppErrorBoundary>,
);
