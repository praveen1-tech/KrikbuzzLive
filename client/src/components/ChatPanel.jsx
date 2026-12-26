import { useState } from 'react';
import { api } from '../api/client';

export function ChatPanel({ matchId, messages, user, token, onRequireAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const handleSend = async (e) => {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError('');
    try {
      await api.sendChat(matchId, trimmed, token);
      setText('');
    } catch (err) {
      setError(err.message || 'Unable to send message');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card" aria-label="Fan chat">
      <div className="section-title">
        <span>Fan Chat</span>
        <span className="stat-pill" style={{ padding: '0.18rem 0.55rem' }}>
          5 / 10s • AI safe
        </span>
      </div>

      {error && (
        <div className="banner banner-error" role="alert">
          {error}
        </div>
      )}

      {messages.length === 0 ? (
        <p className="empty-state">No chat messages yet. Start the cheer!</p>
      ) : (
        <ul className="chat-list" aria-live="polite">
          {messages.map((msg) => (
            <li key={msg.id} className="chat-msg">
              <strong>{msg.userName}: </strong>
              <span>{msg.text}</span>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handleSend} className="field-row" style={{ marginBottom: 0 }}>
        <label htmlFor="chat-input" className="sr-only">
          Chat message
        </label>
        <input
          id="chat-input"
          className="input input-inline"
          type="text"
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Say something about the match...' : 'Sign in to join fan chat'}
          disabled={!user || sending}
        />
        {user ? (
          <button type="submit" className="btn btn-primary" disabled={sending || !text.trim()}>
            {sending ? '...' : 'Send'}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onRequireAuth}>
            Sign In
          </button>
        )}
      </form>
    </section>
  );
}
