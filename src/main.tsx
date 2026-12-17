import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

(window as unknown as {__SUGOROKU_MOUNTED__?: boolean}).__SUGOROKU_MOUNTED__ = true;

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends React.Component<{children: React.ReactNode}, ErrorBoundaryState> {
  state: ErrorBoundaryState = {error: null};

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {error};
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FBF7EE] p-6 text-[#1F2421]">
          <div className="max-w-md rounded-2xl border-2 border-[#1F2421] bg-white p-6 space-y-3 shadow">
            <h1 className="font-display text-xl font-black text-[#D9381E]">
              読み込みエラーが発生しました
            </h1>
            <p className="text-sm text-[#57605A]">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-[#D9381E] px-4 py-2 text-sm font-bold text-white"
            >
              再読み込みする
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
