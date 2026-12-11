import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const rawMsg = error instanceof Error ? error.message : String(error || 'Unexpected error');
    let friendly = 'Something went wrong while syncing SchoolStage data.';
    try {
      const parsed = JSON.parse(rawMsg) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        if (parsed.error.includes('Quota exceeded')) {
          friendly = 'Daily cloud database quota reached. Please try again after midnight Pacific or upgrade the Firebase plan.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          friendly = 'Cloud sync permission check failed. Please sign in with your verified Google account to sync across phones.';
        } else {
          friendly = parsed.error;
        }
      }
    } catch {
      if (rawMsg) friendly = rawMsg;
    }
    return { hasError: true, errorMessage: friendly };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('SchoolStage ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-lg p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display font-bold text-lg text-[#0E1F3D]">
              SchoolStage Cloud Notice
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">{this.state.errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full min-h-[46px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-sm font-bold flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-4 h-4 text-[#D4AF37]" />
            <span>Reload SchoolStage</span>
          </button>
        </div>
      </div>
    );
  }
}
