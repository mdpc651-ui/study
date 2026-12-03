import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application error boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F8FF] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-[#ECEEF5] shadow-lg p-6 text-center space-y-4">
            <h2 className="font-display text-lg font-bold text-[#1E2330]">
              Something went wrong
            </h2>
            <p className="text-xs text-[#5A6070] leading-relaxed break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-11 rounded-full bg-gradient-to-r from-[#F4C62A] to-[#E6B318] text-[#1E2330] font-display font-bold text-sm cursor-pointer hover:brightness-95"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
