import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquareText, Pencil, Trash2 } from 'lucide-react';
import { conversationService } from '../services/apiServices';
import type { ConversationSummary } from '../types';
import { formatDateTime } from '../lib/format';
import { extractErrorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { Skeleton } from '../components/Skeleton';

export function ChatHistoryPage() {
  const { showToast } = useToast();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<ConversationSummary | null>(null);
  const [titleInput, setTitleInput] = useState('');

  useEffect(() => {
    conversationService
      .list()
      .then(setConversations)
      .catch((err) => showToast(extractErrorMessage(err, 'Failed to load chat history'), 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !titleInput.trim()) return;
    try {
      const updated = await conversationService.update(editing.id, {
        title: titleInput.trim(),
        selectedDocumentIds: editing.selectedDocumentIds,
      });
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setEditing(null);
      showToast('Conversation renamed', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleDelete = async (conv: ConversationSummary) => {
    if (!window.confirm(`Delete conversation "${conv.title}"?`)) return;
    try {
      await conversationService.remove(conv.id);
      setConversations((prev) => prev.filter((c) => c.id !== conv.id));
      showToast('Conversation deleted', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Chat History</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Review, rename, delete, or continue previous AI conversations.
          </p>
        </div>
        <Link
          to="/assistant"
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          New Conversation
        </Link>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : !conversations.length ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <MessageSquareText className="mx-auto h-10 w-10 text-slate-400" />
          <p className="mt-3 text-sm font-medium">No conversation history yet</p>
          <Link to="/assistant" className="mt-4 inline-block text-sm font-medium text-indigo-600 hover:underline">
            Start your first AI conversation →
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {conversations.map((conv) => (
            <div
              key={conv.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="min-w-0">
                <Link
                  to={`/assistant/${conv.id}`}
                  className="block truncate text-base font-semibold text-slate-900 hover:text-indigo-600 dark:text-slate-100"
                >
                  {conv.title}
                </Link>
                <p className="mt-1 text-xs text-slate-500">
                  {conv.messageCount} messages · Updated {formatDateTime(conv.updatedAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to={`/assistant/${conv.id}`}
                  className="rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  Continue
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(conv);
                    setTitleInput(conv.title);
                  }}
                  aria-label="Rename conversation"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(conv)}
                  aria-label="Delete conversation"
                  className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold">Rename Conversation</h2>
            <form onSubmit={handleRename} className="mt-4 space-y-4">
              <input
                type="text"
                required
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
