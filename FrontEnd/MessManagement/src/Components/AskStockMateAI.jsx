import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const QUICK_PROMPTS = [
  'Which items are low on stock right now?',
  'What is our monthly spend so far?',
  'Open reports',
  'Open item report',
];

const UI_ROUTES = [
  { keywords: ['item report', 'item-wise', 'item wise'], path: '/dashboard/reports/item-wise', label: 'Item-Wise Report' },
  { keywords: ['monthly report', 'monthly'], path: '/dashboard/reports/monthly', label: 'Monthly Report' },
  { keywords: ['category comparison'], path: '/dashboard/reports/categorycomparison', label: 'Category Comparison' },
  { keywords: ['category report', 'category-wise', 'category wise'], path: '/dashboard/reports/category-wise', label: 'Category Report' },
  { keywords: ['comparison report', 'comparison'], path: '/dashboard/reports/comparison', label: 'Comparison Report' },
  { keywords: ['attendance report'], path: '/dashboard/attendance-report', label: 'Attendance Report' },
  { keywords: ['attendance'], path: '/dashboard/attendance', label: 'Attendance' },
  { keywords: ['available stock', 'stock', 'inventory'], path: '/dashboard/available', label: 'Available Stock' },
  { keywords: ['purchase'], path: '/dashboard/purchase', label: 'Purchase' },
  { keywords: ['dispatch'], path: '/dashboard/dispatch', label: 'Dispatch' },
  { keywords: ['add item', 'add items'], path: '/dashboard/add', label: 'Add Items' },
  { keywords: ['add event'], path: '/dashboard/addevents', label: 'Add Event' },
  { keywords: ['event', 'events'], path: '/dashboard/eventlist', label: 'Event List' },
  { keywords: ['vendor', 'vendors'], path: '/dashboard/vendors', label: 'Vendors' },
  { keywords: ['report', 'reports'], path: '/dashboard/reports', label: 'Reports' },
  { keywords: ['dashboard', 'home'], path: '/dashboard', label: 'Dashboard' },
];

function matchUiAction(text) {
  const lower = text.toLowerCase();
  const isNavIntent = /\b(open|go to|show|navigate|take me to|view)\b/.test(lower);
  if (!isNavIntent) return null;
  return UI_ROUTES.find((r) => r.keywords.some((kw) => lower.includes(kw))) || null;
}

export default function AskStockMateAI() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [btnPos, setBtnPos] = useState({
    x: typeof window !== 'undefined' ? window.innerWidth - 210 : 24,
    y: typeof window !== 'undefined' ? window.innerHeight - 72 : 24,
  });
  const [chatPos, setChatPos] = useState({
    x: typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 420) : 24,
    y: typeof window !== 'undefined' ? Math.max(16, window.innerHeight - 560) : 24,
  });
  const dragRef = useRef(null);

  useEffect(() => {
    const handlePointerMove = (e) => {
      if (!dragRef.current) return;
      const { type, startX, startY, origX, origY, width, height } = dragRef.current;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragRef.current.moved = true;
      }
      const maxX = Math.max(0, window.innerWidth - width);
      const maxY = Math.max(0, window.innerHeight - height);
      const nextX = Math.min(Math.max(0, origX + dx), maxX);
      const nextY = Math.min(Math.max(0, origY + dy), maxY);
      if (type === 'btn') {
        setBtnPos({ x: nextX, y: nextY });
      } else {
        setChatPos({ x: nextX, y: nextY });
      }
    };

    const handlePointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  const startDrag = (type, e, width, height) => {
    const orig = type === 'btn' ? btnPos : chatPos;
    dragRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      origX: orig.x,
      origY: orig.y,
      width,
      height,
      moved: false,
    };
  };
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hi! Ask me anything about RMKStockMate inventory, monthly spend, campus dispatches, or upcoming events.',
    },
  ]);

  const sendQuestion = async (questionText) => {
    const q = (questionText ?? input).trim();
    if (!q || loading) return;

    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    if (!questionText) setInput('');

    const uiAction = matchUiAction(q);
    if (uiAction) {
      navigate(uiAction.path);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Opening ${uiAction.label}...` },
      ]);
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${import.meta.env.VITE_RMK_MESS_URL}/api/ai/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.answer || 'No response received.',
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Could not reach StockMate AI right now. All reports and inventory tools remain available.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onPointerDown={(e) => startDrag('btn', e, 190, 48)}
        onClick={() => {
          if (!dragRef.current?.moved) setOpen(true);
        }}
        style={{
          position: 'fixed',
          left: btnPos.x,
          top: btnPos.y,
          zIndex: 1200,
          backgroundColor: '#164863',
          color: '#ffffff',
          border: 'none',
          borderRadius: 999,
          padding: '12px 20px',
          fontSize: '0.95rem',
          fontWeight: 700,
          boxShadow: '0 6px 18px rgba(22, 72, 99, 0.35)',
          cursor: 'grab',
          userSelect: 'none',
          touchAction: 'none',
        }}
      >
        ✨ Ask StockMate AI
      </button>

      {open && (
        <div
          style={{
            position: 'fixed',
            left: chatPos.x,
            top: chatPos.y,
            width: 'min(400px, 95vw)',
            height: 'min(540px, 85vh)',
            backgroundColor: '#ffffff',
            zIndex: 1300,
            borderRadius: 14,
            overflow: 'hidden',
            boxShadow: '0 12px 32px rgba(0,0,0,0.22)',
            display: 'flex',
            flexDirection: 'column',
            border: '1px solid #cbd5e1',
          }}
        >
          <div
            onPointerDown={(e) => startDrag('chat', e, 400, 540)}
            style={{
              backgroundColor: '#164863',
              color: '#ffffff',
              padding: '14px 18px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'grab',
              userSelect: 'none',
              touchAction: 'none',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>StockMate AI</div>
              <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>
                Read-only Mess Intelligence
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#ffffff',
                fontSize: '1.25rem',
                cursor: 'pointer',
              }}
              aria-label="Close AI drawer"
            >
              ✕
            </button>
          </div>

          <div
            style={{
              padding: '10px 14px',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              backgroundColor: '#f8fafc',
            }}
          >
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendQuestion(prompt)}
                disabled={loading}
                style={{
                  fontSize: '0.75rem',
                  padding: '5px 10px',
                  borderRadius: 999,
                  border: '1px solid #94a3b8',
                  backgroundColor: '#ffffff',
                  color: '#164863',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                {prompt}
              </button>
            ))}
          </div>

          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '85%',
                  backgroundColor: m.role === 'user' ? '#164863' : '#f1f5f9',
                  color: m.role === 'user' ? '#ffffff' : '#0f172a',
                  padding: '9px 13px',
                  borderRadius: 12,
                  fontSize: '0.9rem',
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.45,
                }}
              >
                {m.text}
              </div>
            ))}
            {loading && (
              <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                StockMate AI is thinking...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion();
            }}
            style={{
              padding: 12,
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              gap: 8,
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about stock, spend, campuses..."
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: '0.9rem',
              }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              style={{
                backgroundColor: '#164863',
                color: '#ffffff',
                border: 'none',
                borderRadius: 8,
                padding: '9px 16px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Send
            </button>
          </form>
        </div>
      )}
    </>
  );
}
