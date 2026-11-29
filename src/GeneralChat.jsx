import { Send } from 'lucide-react';
import React, { useState } from 'react';

export function GeneralChat({ api }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(event) {
    event.preventDefault();
    const message = input.trim();
    if (!message || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api('/assistant', { method: 'POST', body: {
        mode: 'general', message, history: messages.slice(-8)
      } });
      setMessages([...messages, { role: 'user', content: message }, { role: 'assistant', content: result.answer }]);
      setInput('');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <>
    <div className="assistant-messages" aria-live="polite">
      {messages.map((m,i) => <div key={i} className={'chat-message ' + m.role}><small>{m.role === 'user' ? 'You' : 'Groq'}</small><p>{m.content}</p></div>)}
      {busy && <p>Waiting for Groq…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    <footer><form className="assistant-input" onSubmit={send}>
      <textarea aria-label="General chat message" placeholder="Ask Groq a question…" value={input} maxLength={2000} disabled={busy} onChange={e => setInput(e.target.value)} onKeyDown={e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form.requestSubmit(); }
      }}/>
      <button className="icon-button" aria-label="Send message" disabled={busy || !input.trim()}><Send size={19}/></button>
    </form><p>General chat sends your conversation to Groq. Keep personal student details out of this chat.</p></footer>
  </>;
}
