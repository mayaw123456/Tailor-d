import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Something went wrong while loading your fit data.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FBF7F5] text-[#3A445D] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E7DFDB] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#3A445D]">
              Unable to sync fit profile
            </h2>
            <p className="text-sm text-[#3A445D]/75 leading-relaxed">
              We ran into a data or permission issue while updating your closet. Refresh to
              reconnect or sign in again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#A4031F] rounded-lg hover:bg-[#89021A] transition-colors whitespace-nowrap"
            >
              Reload tailor&apos;d
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
