import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  details: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      details: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'An unexpected application error occurred.';
    let details: string | null = null;

    if (message.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(message) as {
          error?: string;
          operationType?: string;
          path?: string | null;
        };
        if (parsed.error) {
          message =
            parsed.error.includes('permission-denied') ||
            parsed.error.includes('Missing or insufficient permissions')
              ? 'You do not have permission to perform this database operation.'
              : parsed.error.includes('resource-exhausted')
                ? 'Database quota limit reached temporarily. Please try again in a moment.'
                : parsed.error;
          details = [parsed.operationType, parsed.path].filter(Boolean).join(' · ') || null;
        }
      } catch {
        // Keep original message
      }
    }

    return {
      hasError: true,
      message,
      details,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('SkillMirror ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl shadow-sm p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold text-slate-900">
                Something went wrong
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">{this.state.message}</p>
              {this.state.details && (
                <p className="text-xs font-mono text-slate-500 pt-1">Context: {this.state.details}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload Workspace</span>
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '', details: null });
                window.location.assign('/');
              }}
              className="inline-flex items-center px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
