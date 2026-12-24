import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        const lowerErr = parsed.error.toLowerCase();
        if (lowerErr.includes('quota exceeded')) {
          readable =
            'Daily database quota has been reached. Quota resets daily at midnight Pacific.';
        } else if (lowerErr.includes('permission')) {
          readable =
            'Access denied for this database operation. Please ensure you are signed in with a verified Google account.';
        } else if (
          lowerErr.includes('unavailable') ||
          lowerErr.includes('offline') ||
          lowerErr.includes('could not reach')
        ) {
          readable =
            'Unable to reach the database right now. Please check your internet connection and reload WatchLedger.';
        } else {
          readable = parsed.error;
        }
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('Application error boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F8FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-lg p-8">
            <div className="flex items-center gap-3 text-[#B91C1C] mb-3">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="font-display text-lg font-semibold text-[#0F172A]">
                Something went wrong
              </h1>
            </div>
            <p className="text-sm text-[#475569] leading-relaxed mb-6">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] rounded-md transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload WatchLedger
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
