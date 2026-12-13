import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Send, Loader2, Bot, User, ShieldAlert } from 'lucide-react';
import api from '../api';
import { formatCurrency } from '../utils/helpers';

const QUICK_PROMPTS = [
  'Whisky under 1500 for a dinner party',
  'Something light for a summer party',
  'Premium wine for a gift',
  'Bold rum for the weekend',
  'Best beer deals under 500',
];

function MessageBubble({ msg }) {
  const isUser = msg.role === 'user';
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${isUser ? 'bg-dark-800 text-white' : 'bg-gradient-to-br from-primary to-accent text-white'}`}>
        {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
      </div>
      <div className={`max-w-[85%] sm:max-w-[75%] ${isUser ? 'text-right' : ''}`}>
        <div className={`inline-block px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap text-left ${isUser ? 'bg-dark-900 text-white rounded-tr-sm' : 'bg-white border border-dark-100 shadow-card rounded-tl-sm text-dark-800'}`}>
          {msg.text}
        </div>
        {msg.picks?.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-2 mt-2 text-left">
            {msg.picks.map((p) => (
              <Link key={p.id} to={`/product/${p.id}`} className="flex items-center gap-3 bg-white border border-dark-100 rounded-xl p-2.5 hover:border-primary hover:shadow-card transition group">
                <img src={p.image} alt={p.name} className="w-12 h-12 rounded-lg object-cover bg-dark-50" onError={(e) => { e.currentTarget.src = '/images/placeholder.svg'; }} />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-dark-900 truncate group-hover:text-primary">{p.name}</span>
                  <span className="block text-[11px] text-dark-400">{p.volume} · {p.abv}% ABV</span>
                  <span className="block text-xs font-bold text-primary">{formatCurrency(p.price)}</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Sommelier() {
  const [messages, setMessages] = useState([
    { role: 'assistant', text: 'Namaste! I\'m Sip, your AI sommelier. Tell me the occasion, a budget, or a flavour you love — and I\'ll pick from our live licensed catalog.\n\nTry: "Smooth whisky under 2000 for dinner"' },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const send = async (text) => {
    const message = (text ?? input).trim();
    if (!message || loading) return;
    setMessages((m) => [...m, { role: 'user', text: message }]);
    setInput('');
    setLoading(true);
    try {
      const res = await api.post('/ai/sommelier', { message });
      setMessages((m) => [...m, { role: 'assistant', text: res.data.reply, picks: res.data.picks || [], provider: res.data.provider }]);
    } catch (error) {
      setMessages((m) => [...m, { role: 'assistant', text: `Sorry, I hit a snag (${error.message}). Please try again.` }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center gap-4 mb-2">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary to-accent flex items-center justify-center text-white shadow-premium">
          <Sparkles className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-3xl font-display font-bold text-dark-900">AI Sommelier</h1>
          <p className="text-dark-500 text-sm">Personal picks from the live, excise-certified catalog — in seconds.</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 my-5">
        {QUICK_PROMPTS.map((q) => (
          <button key={q} onClick={() => send(q)} disabled={loading} className="px-3.5 py-1.5 rounded-full bg-white border border-dark-200 text-sm text-dark-700 hover:border-primary hover:text-primary hover:bg-primary-50 transition disabled:opacity-50">
            {q}
          </button>
        ))}
      </div>

      <div className="bg-gradient-to-b from-primary-50/60 to-dark-50 rounded-3xl border border-dark-100 shadow-card overflow-hidden">
        <div ref={scrollRef} className="h-[480px] overflow-y-auto p-4 sm:p-6 space-y-5">
          {messages.map((m, i) => <MessageBubble key={i} msg={m} />)}
          {loading && (
            <div className="flex gap-3 items-center text-dark-400 text-sm">
              <span className="w-9 h-9 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center text-white"><Bot className="w-4 h-4" /></span>
              <Loader2 className="w-4 h-4 animate-spin" /> Sip is browsing the shelves…
            </div>
          )}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="border-t border-dark-100 bg-white p-3 flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. Light gin under 1200 for a party…"
            className="flex-1 px-4 py-3 rounded-xl border border-dark-200 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
          />
          <button type="submit" disabled={loading || !input.trim()} className="inline-flex items-center gap-2 bg-primary text-white px-5 py-3 rounded-xl font-medium hover:bg-primary-800 transition disabled:opacity-40">
            <Send className="w-4 h-4" /> Ask Sip
          </button>
        </form>
      </div>

      <p className="flex items-center gap-2 text-xs text-dark-400 mt-4">
        <ShieldAlert className="w-4 h-4 flex-shrink-0" />
        Picks come from licensed FL OFF shops at excise MRP. Sales only to verified customers aged 21+. Please enjoy responsibly.
      </p>
    </div>
  );
}
