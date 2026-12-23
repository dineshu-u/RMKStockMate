import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import axios from 'axios';
import { isTokenValid } from '../utils/auth';
import { useLocation, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const STARTER_CHIPS = [
  'Show available stock',
  'Open Item-Wise Report',
  'Compare chicken for this month vs last month',
];

const AskButton = styled.button`
  position: fixed;
  right: 24px;
  bottom: ${(props) => (props.$lifted ? '104px' : '24px')};
  z-index: 40;
  background-color: #164863;
  color: #ffffff;
  border: none;
  border-radius: 999px;
  padding: 12px 22px;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
  transition: bottom 0.2s ease, background-color 0.2s ease;

  &:hover {
    background-color: #0d3449;
  }
`;

const DrawerPanel = styled.section`
  position: fixed;
  right: 24px;
  bottom: 88px;
  z-index: 1200;
  width: min(420px, calc(100vw - 32px));
  height: min(620px, calc(100vh - 120px));
  display: flex;
  flex-direction: column;
  background-color: #ffffff;
  border: 2px solid #164863;
  border-radius: 16px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3);
  overflow: hidden;

  /* Once dragged, top/left are set inline (see DrawerPanel style prop). */
  ${(props) => (props.$isDragging ? 'cursor: grabbing;' : '')}
`;

const DrawerHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  background-color: #164863;
  color: #ffffff;
  /* Drag handle for moving the assistant window (mouse or touch). */
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;

  h2 {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
  }

  p {
    margin: 2px 0 0;
    font-size: 15px;
    color: #d6e6ef;
  }
`;

const CloseButton = styled.button`
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border-radius: 8px;
  border: 2px solid #ffffff;
  background-color: transparent;
  color: #ffffff;
  font-size: 22px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;

  &:hover {
    background-color: rgba(255, 255, 255, 0.15);
  }
`;

const MessagesArea = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
  background-color: #f4f8fa;
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const EmptyText = styled.p`
  margin: 0 0 4px;
  font-size: 16px;
  line-height: 1.5;
  color: #172b38;
`;

const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const StarterChip = styled.button`
  padding: 10px 16px;
  border-radius: 999px;
  border: 2px solid #164863;
  background-color: #e6f0f5;
  color: #164863;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background-color: #d0e8f0;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const Bubble = styled.div`
  max-width: 88%;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 16px;
  line-height: 1.5;
  /* Assistant bubbles render Markdown blocks (no pre-line there). */
  white-space: ${(props) => (props.$role === 'user' ? 'pre-line' : 'normal')};
  overflow-wrap: anywhere;
  align-self: ${(props) => (props.$role === 'user' ? 'flex-end' : 'flex-start')};
  background-color: ${(props) => (props.$role === 'user' ? '#164863' : '#ffffff')};
  color: ${(props) => (props.$role === 'user' ? '#ffffff' : '#172b38')};
  border: ${(props) => (props.$role === 'user' ? 'none' : '1px solid #c3d5e0')};
`;

const AssistantContent = styled.div`
  p {
    margin: 0 0 8px;
  }

  p:last-child {
    margin-bottom: 0;
  }

  ul,
  ol {
    margin: 0 0 8px;
    padding-left: 20px;
  }

  li {
    margin: 2px 0;
  }

  code {
    font-size: 14px;
    background-color: #eef4f8;
    padding: 1px 4px;
    border-radius: 4px;
  }
`;

const TableScroll = styled.div`
  overflow-x: auto;
  max-width: 100%;
  margin: 8px 0;
`;

const AssistantTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
  line-height: 1.4;

  th,
  td {
    border: 1px solid #b9cfdd;
    padding: 6px 10px;
    text-align: left;
    vertical-align: top;
    overflow-wrap: anywhere;
  }

  /* Number columns line up neatly on the right. */
  th:nth-child(n + 2),
  td:nth-child(n + 2) {
    text-align: right;
  }

  th {
    background-color: #164863;
    color: #ffffff;
    font-weight: 700;
  }

  tbody tr:nth-child(even) {
    background-color: #eef4f8;
  }
`;

const TypingText = styled.p`
  margin: 0;
  font-size: 15px;
  color: #334155;
`;

const ConfirmCard = styled.div`
  border: 2px solid #164863;
  background-color: #e6f0f5;
  border-radius: 12px;
  padding: 14px 16px;
  align-self: stretch;

  h3 {
    margin: 0 0 8px;
    font-size: 18px;
    color: #164863;
  }

  p {
    margin: 0 0 10px;
    font-size: 16px;
    line-height: 1.5;
    color: #172b38;
    overflow-wrap: anywhere;
  }

  ul {
    margin: 0 0 14px;
    padding-left: 20px;
    font-size: 15px;
    line-height: 1.5;
    color: #172b38;
  }
`;

const ConfirmActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
`;

const ApproveButton = styled.button`
  /* Green is for sending. */
  background-color: #2e7d32;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 10px 18px;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;

  &:hover:not(:disabled) {
    background-color: #1b5e20;
  }

  &:disabled {
    background-color: #9e9e9e;
    cursor: not-allowed;
  }
`;

const CancelConfirmButton = styled.button`
  background-color: #ffffff;
  color: #164863;
  border: 2px solid #164863;
  border-radius: 8px;
  padding: 10px 18px;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;

  &:hover:not(:disabled) {
    background-color: #d0e8f0;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const InputForm = styled.form`
  display: flex;
  gap: 8px;
  padding: 12px;
  border-top: 2px solid #164863;
  background-color: #ffffff;
`;

const MessageInput = styled.input`
  flex: 1;
  min-width: 0;
  padding: 12px 14px;
  border: 2px solid #164863;
  border-radius: 8px;
  font-size: 16px;
  color: #172b38;
  box-sizing: border-box;

  &::placeholder {
    color: #64748b;
  }
`;

const SendButton = styled.button`
  flex-shrink: 0;
  background-color: #2e7d32;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 10px 18px;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;

  &:hover:not(:disabled) {
    background-color: #1b5e20;
  }

  &:disabled {
    background-color: #9e9e9e;
    cursor: not-allowed;
  }
`;

function AgentDrawer() {
  const navigate = useNavigate();
  const location = useLocation();
  const messagesRef = useRef(null);
  const panelRef = useRef(null);
  const dragOffsetRef = useRef({ dx: 0, dy: 0 });

  const [isOpen, setIsOpen] = useState(false);
  const [lifted, setLifted] = useState(false);
  // Top-left position once the user drags the window; null = default corner.
  const [dragPos, setDragPos] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const [isConfirming, setIsConfirming] = useState(false);

  // Lift the Ask button above the Back-to-Top button when that appears.
  useEffect(() => {
    const onScroll = () => setLifted(window.pageYOffset > 300);
    onScroll();
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (messagesRef.current) {
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
    }
  }, [messages, isOpen, pendingConfirmation, isLoading]);

  // Keep a dragged window fully on screen (also after a window resize).
  const clampPosition = (x, y, rect) => {
    const pad = 8;
    const maxX = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxY = Math.max(pad, window.innerHeight - rect.height - pad);
    return {
      x: Math.min(Math.max(x, pad), maxX),
      y: Math.min(Math.max(y, pad), maxY),
    };
  };

  useEffect(() => {
    if (!dragPos) return;
    const onResize = () => {
      if (panelRef.current) {
        const rect = panelRef.current.getBoundingClientRect();
        setDragPos((prev) => (prev ? clampPosition(prev.x, prev.y, rect) : prev));
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragPos !== null]);

  const handleDragStart = (event) => {
    // Ignore drags starting on the Close button (or any button).
    if (event.target.closest('button')) return;
    if (!panelRef.current) return;

    const rect = panelRef.current.getBoundingClientRect();
    dragOffsetRef.current = {
      dx: event.clientX - rect.left,
      dy: event.clientY - rect.top,
    };
    setIsDragging(true);
    // Switch from corner anchoring to top-left at the current spot (no jump).
    setDragPos({ x: rect.left, y: rect.top });

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (_) {
      // Pointer capture is best-effort (not available in some test envs).
    }
  };

  const handleDragMove = (event) => {
    if (!isDragging || !panelRef.current) return;
    const rect = panelRef.current.getBoundingClientRect();
    setDragPos(
      clampPosition(
        event.clientX - dragOffsetRef.current.dx,
        event.clientY - dragOffsetRef.current.dy,
        rect
      )
    );
  };

  const handleDragEnd = () => {
    setIsDragging(false);
  };

  // Authenticated UI only: dashboard pages with a valid (unexpired) token.
  if (!location.pathname.startsWith('/dashboard') || !isTokenValid()) {
    return null;
  }

  const appendAssistant = (text) => {
    setMessages((prev) => [...prev, { role: 'assistant', content: text }]);
  };

  const navigateIfRequested = (data) => {
    const route = data?.navigateTo || data?.route || data?.navigate_to;
    if (route) {
      const filters = data?.filters ? { ...data.filters, _ts: Date.now() } : { _ts: Date.now() };
      navigate(route, { state: { aiFilters: filters } });
      setIsOpen(false);
      return true;
    }
    return false;
  };

  const sendMessage = async (rawText) => {
    const text = String(rawText || '').trim();
    if (!text || isLoading) return;

    const nextMessages = [...messages, { role: 'user', content: text }];
    setMessages(nextMessages);
    setInput('');
    setIsLoading(true);

    try {
      const slidingWindow = nextMessages
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await axios.post(`${import.meta.env.VITE_RMK_MESS_URL}/ai/agent`, {
        messages: slidingWindow,
      });
      const data = res.data || {};

      if (data.status === 'confirmation_required') {
        setPendingConfirmation(data);
        appendAssistant(
          data.reply || 'I can send that report email. Please check it below and press Approve if it looks correct.'
        );
        return;
      }

      appendAssistant(
        data.reply ||
          data.message ||
          'Sorry, I could not think of an answer to that. Please try asking in a different way.'
      );
      navigateIfRequested(data);
    } catch (error) {
      appendAssistant(
        error.response?.data?.reply ||
          error.response?.data?.message ||
          'Sorry, I could not reach the Assistant just now. Please check your connection and try again in a moment.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!pendingConfirmation || isConfirming) return;
    setIsConfirming(true);
    try {
      const res = await axios.post(`${import.meta.env.VITE_RMK_MESS_URL}/ai/confirm`, {
        actionId: pendingConfirmation.actionId,
        approved: true,
      });
      appendAssistant(
        res.data?.reply || res.data?.message || 'Done — the report email was sent.'
      );
    } catch (error) {
      appendAssistant(
        error.response?.data?.reply ||
          error.response?.data?.message ||
          'Sorry, the report email could not be sent. Please try again.'
      );
    } finally {
      setPendingConfirmation(null);
      setIsConfirming(false);
    }
  };

  const handleCancelConfirmation = () => {
    const actionId = pendingConfirmation?.actionId;
    setPendingConfirmation(null);
    appendAssistant("Okay, I won't send that email.");
    if (actionId) {
      axios
        .post(`${import.meta.env.VITE_RMK_MESS_URL}/ai/confirm`, { actionId, approved: false })
        .catch(() => {});
    }
  };

  const payload = pendingConfirmation?.payload || {};

  return (
    <>
      <AskButton
        className="no-print"
        type="button"
        $lifted={!isOpen && lifted}
        aria-expanded={isOpen}
        aria-label="Ask Assistant"
        onClick={() => setIsOpen((open) => !open)}
      >
        Ask Assistant
      </AskButton>

      {isOpen && (
        <DrawerPanel
          className="no-print"
          ref={panelRef}
          $isDragging={isDragging}
          style={
            dragPos
              ? { left: `${dragPos.x}px`, top: `${dragPos.y}px`, right: 'auto', bottom: 'auto' }
              : undefined
          }
          role="dialog"
          aria-label="StockMate Assistant"
        >
          <DrawerHeader
            title="Drag to move this window"
            onPointerDown={handleDragStart}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
          >
            <div>
              <h2>StockMate Assistant</h2>
              <p>Ask about stock, reports or attendance. Drag the top bar to move me.</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setPendingConfirmation(null);
                  setInput('');
                }}
                style={{
                  background: 'rgba(255,255,255,0.16)',
                  color: '#ffffff',
                  border: '1px solid rgba(255,255,255,0.35)',
                  borderRadius: 6,
                  padding: '4px 10px',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                New Chat
              </button>
              <CloseButton
                type="button"
                aria-label="Close assistant"
                onClick={() => setIsOpen(false)}
              >
                ×
              </CloseButton>
            </div>
          </DrawerHeader>

          <MessagesArea ref={messagesRef} aria-live="polite">
            {messages.length === 0 && (
              <>
                <EmptyText>
                  Hello! You can ask me things like “how much chicken is in stock?” or tap one of these:
                </EmptyText>
                <ChipRow>
                  {STARTER_CHIPS.map((chip) => (
                    <StarterChip
                      key={chip}
                      type="button"
                      disabled={isLoading}
                      onClick={() => sendMessage(chip)}
                    >
                      {chip}
                    </StarterChip>
                  ))}
                </ChipRow>
              </>
            )}

            {messages.map((message, index) => (
              <Bubble key={index} $role={message.role}>
                {message.role === 'assistant' ? (
                  <AssistantContent>
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        table: ({ children }) => (
                          <TableScroll>
                            <AssistantTable>{children}</AssistantTable>
                          </TableScroll>
                        ),
                      }}
                    >
                      {message.content}
                    </ReactMarkdown>
                  </AssistantContent>
                ) : (
                  message.content
                )}
              </Bubble>
            ))}

            {pendingConfirmation && (
              <ConfirmCard>
                <h3>Please confirm</h3>
                <p>{pendingConfirmation.summary || 'Send this report email?'}</p>
                <ul>
                  {payload.to && <li>To: {payload.to}</li>}
                  {payload.items?.length > 0 && <li>Items: {payload.items.join(', ')}</li>}
                  {payload.fdate1 && payload.tdate1 && (
                    <li>Period 1: {payload.fdate1} to {payload.tdate1}</li>
                  )}
                  {payload.fdate2 && payload.tdate2 && (
                    <li>Period 2: {payload.fdate2} to {payload.tdate2}</li>
                  )}
                </ul>
                <ConfirmActions>
                  <ApproveButton type="button" onClick={handleApprove} disabled={isConfirming}>
                    {isConfirming ? 'Sending...' : 'Approve'}
                  </ApproveButton>
                  <CancelConfirmButton
                    type="button"
                    onClick={handleCancelConfirmation}
                    disabled={isConfirming}
                  >
                    Cancel
                  </CancelConfirmButton>
                </ConfirmActions>
              </ConfirmCard>
            )}

            {isLoading && <TypingText>Assistant is typing...</TypingText>}
          </MessagesArea>

          <InputForm
            onSubmit={(event) => {
              event.preventDefault();
              sendMessage(input);
            }}
          >
            <MessageInput
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Type your question here..."
              aria-label="Type your question"
              autoFocus
            />
            <SendButton type="submit" disabled={isLoading || !input.trim()}>
              Send
            </SendButton>
          </InputForm>
        </DrawerPanel>
      )}
    </>
  );
}

export default AgentDrawer;
