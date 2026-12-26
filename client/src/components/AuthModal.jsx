import { useEffect, useState } from 'react';
import { api } from '../api/client';

export function AuthModal({ initialMode = 'login', onClose, onSuccess }) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res =
        mode === 'signup'
          ? await api.signup({ name: name.trim(), email: email.trim(), password })
          : await api.login({ email: email.trim(), password });
      onSuccess(res);
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="card modal-card">
        <div className="section-title">
          <h2 id="auth-modal-title" style={{ margin: 0, fontSize: '1.05rem' }}>
            {mode === 'signup' ? 'Create Fan Account' : 'Sign In'}
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close sign in dialog"
          >
            Close
          </button>
        </div>

        {error && (
          <div className="banner banner-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <div style={{ marginBottom: '0.6rem' }}>
              <label htmlFor="auth-name" className="crease-label">
                Name
              </label>
              <input
                id="auth-name"
                className="input"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your display name"
              />
            </div>
          )}

          <div style={{ marginBottom: '0.6rem' }}>
            <label htmlFor="auth-email" className="crease-label">
              Email
            </label>
            <input
              id="auth-email"
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
            />
          </div>

          <div style={{ marginBottom: '0.8rem' }}>
            <label htmlFor="auth-password" className="crease-label">
              Password
            </label>
            <input
              id="auth-password"
              className="input"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
            />
          </div>

          <div className="field-row" style={{ justifyContent: 'space-between', marginBottom: 0 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setError('');
                setMode(mode === 'login' ? 'signup' : 'login');
              }}
            >
              {mode === 'login' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
            </button>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Please wait...' : mode === 'signup' ? 'Sign Up' : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
