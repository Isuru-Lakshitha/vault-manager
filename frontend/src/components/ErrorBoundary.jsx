import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { logError } from '../utils/errorLogger';
import { refreshAfterChunkError } from '../utils/chunkRecovery';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo);
    logError(error, {
      level: 'error',
      context: errorInfo?.componentStack || 'ErrorBoundary',
    });
    const msg = error?.message || '';
    if (
      msg.includes('MIME type') ||
      msg.includes('dynamically imported module') ||
      msg.includes('Loading chunk') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('Failed to fetch')
    ) {
      refreshAfterChunkError();
    }
  }

  handleReload = () => refreshAfterChunkError({ manual: true });

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '60vh', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: '1.5rem',
          padding: '2rem', textAlign: 'center' }}>
          <div style={{
            width: 64, height: 64, borderRadius: 16,
            background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            <AlertTriangle size={28} color="#f87171" />
          </div>
          <div>
            <h2 style={{ margin: '0 0 0.5rem', color: 'var(--text-primary)', fontSize: '1.3rem' }}>Something went wrong</h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem', maxWidth: 400 }}>
              An update was deployed. Click below to load the latest version.
            </p>
            {this.state.error && (
              <pre style={{ marginTop: '1rem', color: 'var(--mm-danger)', fontSize: '0.72rem', textAlign: 'left', background: 'rgba(248,113,113,0.05)', padding: '0.75rem', borderRadius: 8, maxWidth: 480, overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                {this.state.error.message}
              </pre>
            )}
          </div>
          <button
            onClick={this.handleReload}
            style={{
              padding: '0.75rem 1.5rem', borderRadius: 12,
              background: 'linear-gradient(135deg, #818cf8, #a78bfa)',
              color: 'white', border: 'none', cursor: 'pointer', fontSize: '0.9rem', fontWeight: 600,
              transition: 'transform 0.2s, box-shadow 0.2s'
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 8px 24px rgba(129,140,248,0.3)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = 'none'; }}
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
