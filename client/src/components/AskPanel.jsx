import { useState } from 'react';
import { api } from '../api/client';

const QUICK_QUESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What is the current score and run rate?',
];

export function AskPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');

  const SpeechRecognition =
    typeof window !== 'undefined' &&
    (window.SpeechRecognition || window.webkitSpeechRecognition);

  const submitQuestion = async (q) => {
    const clean = q.trim();
    if (!clean) return;
    setAsking(true);
    setError('');
    try {
      const res = await api.askMatch(matchId, clean);
      setAnswer(res.answer);
    } catch (err) {
      setError(err.message || 'Unable to answer right now');
    } finally {
      setAsking(false);
    }
  };

  const handleVoiceAsk = () => {
    if (!SpeechRecognition || listening) return;
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    setListening(true);
    setError('');

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setQuestion(transcript);
      if (transcript.trim()) {
        submitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setError('Voice input failed or microphone permission was denied.');
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  return (
    <section className="card" aria-label="Ask the match">
      <div className="section-title">
        <span>Ask the Match</span>
        <span className="stat-pill" style={{ padding: '0.18rem 0.55rem' }}>
          Grounded AI
        </span>
      </div>

      <div className="chips">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="chip"
            disabled={asking}
            onClick={() => {
              setQuestion(q);
              submitQuestion(q);
            }}
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="field-row"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          className="input input-inline"
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask e.g. Who is the top scorer?"
        />
        {SpeechRecognition && (
          <button
            type="button"
            className="btn"
            onClick={handleVoiceAsk}
            disabled={asking || listening}
            aria-label="Voice ask"
            title="Ask with voice"
          >
            {listening ? 'Listening...' : 'Mic'}
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={asking || !question.trim()}>
          {asking ? '...' : 'Ask'}
        </button>
      </form>

      {error && (
        <div className="banner banner-error" role="alert">
          {error}
        </div>
      )}

      {answer ? (
        <div className="banner banner-ok" role="status" style={{ marginBottom: 0 }}>
          {answer}
        </div>
      ) : (
        <p className="empty-state" style={{ padding: 0 }}>
          Answers strictly from stored match balls—never guesses missing data.
        </p>
      )}
    </section>
  );
}
