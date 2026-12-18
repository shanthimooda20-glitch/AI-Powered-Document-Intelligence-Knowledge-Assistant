import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  BookOpen,
  CheckSquare,
  FileText,
  MessageSquarePlus,
  Mic,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import { aiService, conversationService, documentService } from '../services/apiServices';
import type { ChatMessage, ChatMode, Citation, ConversationSummary, DocumentItem } from '../types';
import { extractErrorMessage } from '../lib/api';
import { formatRelativeTime } from '../lib/format';
import { useToast } from '../context/ToastContext';

const SUGGESTED_QUESTIONS = [
  'Summarize the key points of these documents.',
  'What are the important deadlines or payment terms?',
  'Explain any leave, benefits, or HR policies.',
  'What are the major risk factors or legal clauses?',
];

export function AiChatWorkspacePage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeCitations, setActiveCitations] = useState<Citation[]>([]);
  const [activeConvTitle, setActiveConvTitle] = useState('New Knowledge Session');
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [chatMode, setChatMode] = useState<ChatMode>('GENERAL');

  const loadSidebarData = useCallback(async () => {
    try {
      const [convList, docPage] = await Promise.all([
        conversationService.list(),
        documentService.list({ page: 0, size: 50, status: 'COMPLETED' }),
      ]);
      setConversations(convList);
      setDocuments(docPage.content);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load workspace data'), 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadSidebarData();
  }, [loadSidebarData]);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setActiveCitations([]);
      setActiveConvTitle('New Knowledge Session');
      setChatMode('GENERAL');
      setSelectedDocIds([]);
      return;
    }
    conversationService
      .get(conversationId)
      .then((detail) => {
        setMessages(detail.messages);
        setActiveConvTitle(detail.title);
        setChatMode(detail.mode ?? 'GENERAL');
        if (detail.selectedDocumentIds?.length) {
          setSelectedDocIds(detail.selectedDocumentIds);
        } else {
          setSelectedDocIds([]);
        }
        const lastAssistant = [...detail.messages].reverse().find((m) => m.role === 'ASSISTANT');
        setActiveCitations(lastAssistant?.citations ?? []);
      })
      .catch((err) => showToast(extractErrorMessage(err, 'Conversation not found'), 'error'));
  }, [conversationId, showToast]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const toggleDocSelection = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSend = async (textToSend?: string) => {
    const q = (textToSend ?? question).trim();
    if (!q || sending) return;

    const optimisticUser: ChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'USER',
      content: q,
      grounded: true,
      citations: [],
      tokensUsed: 0,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    if (!textToSend) setQuestion('');
    setSending(true);

    try {
      const res = await aiService.chat({
        conversationId,
        question: q,
        documentIds: selectedDocIds.length ? selectedDocIds : undefined,
        chatMode,
      });

      const assistantMsg: ChatMessage = {
        id: res.messageId,
        role: 'ASSISTANT',
        content: res.answer,
        grounded: res.grounded,
        citations: res.citations,
        tokensUsed: res.tokensUsed,
        createdAt: res.createdAt,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      setActiveCitations(res.citations);
      setActiveConvTitle(res.conversationTitle);

      if (!conversationId) {
        navigate(`/assistant/${res.conversationId}`, { replace: true });
      }
      loadSidebarData();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      showToast(extractErrorMessage(err, 'AI request failed'), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="mx-auto grid h-[calc(100vh-7rem)] max-w-[1440px] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left Sidebar: Conversations & Document Scope */}
      <aside className="flex flex-col gap-4 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
        <Link
          to="/voice"
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300"
        >
          <Mic className="h-4 w-4" /> Live Voice
        </Link>
        <button
          type="button"
          onClick={() => navigate('/assistant')}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700"
        >
          <MessageSquarePlus className="h-4 w-4" /> New Chat
        </button>

        <div className="min-h-0 flex-1 overflow-y-auto space-y-4 pr-1">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Document Scope ({selectedDocIds.length || 'All'})
              </span>
              {selectedDocIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDocIds([])}
                  className="text-[11px] text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Use All
                </button>
              )}
            </div>
            {!documents.length ? (
              <p className="text-xs text-slate-500">
                No processed documents yet.{' '}
                <Link to="/upload" className="text-indigo-600 underline">Upload one</Link>.
              </p>
            ) : (
              <div className="space-y-1">
                {documents.map((doc) => {
                  const selected = selectedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDocSelection(doc.id)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                        selected
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {selected ? (
                        <CheckSquare className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      ) : (
                        <Square className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )
                      }
                      <span className="truncate">{doc.title}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <span className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recent Chats
            </span>
            <div className="space-y-1">
              {conversations.slice(0, 12).map((conv) => (
                <Link
                  key={conv.id}
                  to={`/assistant/${conv.id}`}
                  className={`block rounded-lg px-2.5 py-2 text-xs transition-colors ${
                    conv.id === conversationId
                      ? 'bg-slate-100 font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <p className="truncate">{conv.title}</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {formatRelativeTime(conv.updatedAt)}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* Center Panel: Chat Interface */}
      <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-4 w-4 shrink-0 text-indigo-500" />
            <h1 className="truncate text-sm font-semibold">{activeConvTitle}</h1>
          </div>
          <select
            value={chatMode}
            onChange={(e) => setChatMode(e.target.value as ChatMode)}
            aria-label="Chat mode"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="GENERAL">General AI</option>
            <option value="DOCUMENT">Document AI</option>
            <option value="AGENT">AI Agent</option>
          </select>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!messages.length ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-semibold">Ask DocuMind AI anything</h2>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Answers are grounded in your selected documents using semantic vector retrieval and cite exact page numbers.
              </p>
              <div className="mt-6 grid w-full max-w-lg gap-2 sm:grid-cols-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'USER' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'USER'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                  {msg.role === 'ASSISTANT' && msg.citations?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                      {msg.citations.map((c, idx) => (
                        <button
                          key={`${c.documentId}-${c.pageNumber}-${idx}`}
                          type="button"
                          onClick={() => setActiveCitations(msg.citations)}
                          className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                        >
                          <FileText className="h-3 w-3" />
                          {c.documentTitle} · p.{c.pageNumber}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                Searching documents and synthesizing grounded answer...
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="border-t border-slate-100 p-3 dark:border-slate-800"
        >
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question about your uploaded documents..."
              aria-label="Ask a question"
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-900"
            />
            <button
              type="submit"
              disabled={sending || !question.trim()}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </section>

      {/* Right Panel: Relevant Sources & Citations */}
      <aside className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
          <BookOpen className="h-4 w-4 text-indigo-500" />
          <h2 className="text-sm font-semibold">Sources & Citations</h2>
        </div>

        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          {!activeCitations.length ? (
            <p className="text-xs text-slate-500">
              Ask a question to inspect the retrieved document excerpts, similarity scores, and page references used for the answer.
            </p>
          ) : (
            activeCitations.map((citation, idx) => (
              <div
                key={`${citation.documentId}-${citation.pageNumber}-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/documents/${citation.documentId}`}
                    className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    {citation.documentTitle}
                  </Link>
                  <span className="shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    Page {citation.pageNumber}
                  </span>
                </div>
                {citation.sectionTitle && (
                  <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                    {citation.sectionTitle}
                  </p>
                )}
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  &ldquo;{citation.snippet}&rdquo;
                </p>
                <p className="mt-2 text-[10px] text-slate-400">
                  Relevance: {Math.round(citation.similarityScore * 100)}%
                </p>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
