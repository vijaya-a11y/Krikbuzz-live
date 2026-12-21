import { Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

interface AskMatchPanelProps {
  matchId: string;
}

interface QAEntry {
  id: string;
  question: string;
  answer: string;
  timestamp: string;
}

const SAMPLE_QUESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What is the current score and run rate?',
  'Who won the 2011 World Cup?',
];

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export const AskMatchPanel: React.FC<AskMatchPanelProps> = ({ matchId }) => {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QAEntry[]>([]);
  const [listening, setListening] = useState(false);
  const [speakAnswers, setSpeakAnswers] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (SpeechRec) {
      setVoiceSupported(true);
    }
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const submitQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || loading) return;

    setLoading(true);
    setError(null);
    setQuestion('');

    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not answer your question right now.');
        return;
      }

      const entry: QAEntry = {
        id: `${Date.now()}`,
        question: q,
        answer: data.answer,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setHistory((prev) => [entry, ...prev].slice(0, 12));

      if (speakAnswers && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(data.answer);
        utter.rate = 1.04;
        window.speechSynthesis.speak(utter);
      }
    } catch {
      setError('Unable to reach match analyst while offline.');
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    rec.onerror = () => {
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <section
      aria-label="Ask the Match AI Analyst"
      className="bg-white rounded-2xl border border-slate-200/80 flex flex-col h-[520px] lg:h-[580px] overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
        <div>
          <h2 className="text-base font-bold text-slate-900">Ask the Match</h2>
          <p className="text-[11px] text-slate-500">
            Strictly grounded in live stored stats · Refuses unknown facts
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSpeakAnswers((v) => !v)}
          aria-pressed={speakAnswers}
          title={speakAnswers ? 'Mute voice readout' : 'Read answers aloud'}
          className={`min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
            speakAnswers ? 'bg-emerald-50 text-emerald-700' : 'text-slate-500 hover:bg-slate-100'
          }`}
        >
          {speakAnswers ? (
            <Volume2 className="w-4 h-4" aria-hidden="true" />
          ) : (
            <VolumeX className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Quick Prompt Chips */}
      <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/50 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {SAMPLE_QUESTIONS.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={loading}
            onClick={() => submitQuestion(sample)}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:border-emerald-500 hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {sample}
          </button>
        ))}
      </div>

      {/* Q&A Transcript */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4" aria-live="polite">
        {loading && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 animate-pulse">
            <p className="text-xs font-medium text-slate-600">Checking live match database...</p>
          </div>
        )}

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}

        {history.length === 0 && !loading ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-slate-700">Ask by text or voice</p>
            <p className="text-xs text-slate-500 mt-1 max-w-xs">
              Ask about top scorers, bowling spells, extras, or chase targets. Every figure is verified against the stored live scorecard.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className="space-y-2 pb-4 border-b border-slate-100 last:border-0"
            >
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900">{item.question}</p>
                <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                  {item.timestamp}
                </span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed bg-slate-50/80 rounded-xl p-3 border border-slate-200/60">
                {item.answer}
              </p>
            </article>
          ))
        )}
      </div>

      {/* Input Form with Bonus Voice Mic */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="p-3 border-t border-slate-100 bg-slate-50/70 flex items-center gap-2 shrink-0"
      >
        {voiceSupported && (
          <button
            type="button"
            onClick={toggleVoiceInput}
            aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
            aria-pressed={listening}
            className={`min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              listening
                ? 'bg-red-600 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:border-emerald-500 hover:text-emerald-700'
            }`}
          >
            {listening ? (
              <MicOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Mic className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        )}
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-match-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder={listening ? 'Listening... speak your question' : 'Ask about scores, batters, bowlers...'}
          className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-colors inline-flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
};
