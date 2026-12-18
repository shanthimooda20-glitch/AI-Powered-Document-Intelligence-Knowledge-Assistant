import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  FileText,
  HardDrive,
  MessageSquareText,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { dashboardService } from '../services/apiServices';
import type { DashboardSummary } from '../types';
import { formatBytes, formatRelativeTime } from '../lib/format';
import { extractErrorMessage } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';
import { Skeleton } from '../components/Skeleton';

export function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await dashboardService.getSummary();
      setSummary(data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load dashboard metrics'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <Skeleton className="h-9 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-6 text-center dark:border-rose-900/50 dark:bg-slate-900">
        <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <RefreshCw className="h-4 w-4" /> Retry
        </button>
      </div>
    );
  }

  const storagePct = summary && summary.storageQuotaBytes > 0
    ? Math.min(100, Math.round((summary.storageUsedBytes / summary.storageQuotaBytes) * 100))
    : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Knowledge Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Monitor document processing, AI queries, and workspace storage.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/upload"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
          >
            <Upload className="h-4 w-4" /> Upload Documents
          </Link>
          <Link
            to="/assistant"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Sparkles className="h-4 w-4 text-indigo-500" /> Ask AI Assistant
          </Link>
        </div>
      </div>

      {/* Metrics grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Documents</span>
            <FileText className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-3xl font-semibold text-slate-900 dark:text-slate-100">
            {summary?.totalDocuments ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary?.processingDocuments ?? 0} in queue · {summary?.failedDocuments ?? 0} failed
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Processed & Indexed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-3xl font-semibold text-slate-900 dark:text-slate-100">
            {summary?.processedDocuments ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ready for RAG & semantic search
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Questions Asked</span>
            <MessageSquareText className="h-4 w-4 text-violet-500" />
          </div>
          <p className="mt-2 text-3xl font-semibold text-slate-900 dark:text-slate-100">
            {summary?.totalQuestionsAsked ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Grounded with document citations
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Storage Usage</span>
            <HardDrive className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {formatBytes(summary?.storageUsedBytes ?? 0)}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${storagePct}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {storagePct}% of {formatBytes(summary?.storageQuotaBytes ?? 0)}
          </p>
        </div>
      </div>

      {/* Recent lists */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Recent Documents</h2>
            <Link to="/documents" className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              View all
            </Link>
          </div>

          {!summary?.recentDocuments.length ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
              <FileText className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No documents uploaded yet</p>
              <p className="mt-1 text-xs text-slate-500">Upload PDF, DOCX, or TXT files to build your knowledge base.</p>
              <Link
                to="/upload"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Upload className="h-3.5 w-3.5" /> Upload First Document
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.recentDocuments.map((doc) => (
                <Link
                  key={doc.id}
                  to={`/documents/${doc.id}`}
                  className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {doc.title}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {formatBytes(doc.fileSize)} · {doc.pageCount} pages · {formatRelativeTime(doc.createdAt)}
                    </p>
                  </div>
                  <StatusBadge status={doc.status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Recent Conversations</h2>
            <Link to="/history" className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              View history
            </Link>
          </div>

          {!summary?.recentConversations.length ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
              <MessageSquareText className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No conversations yet</p>
              <p className="mt-1 text-xs text-slate-500">Ask questions about your documents using natural language.</p>
              <div className="mt-4 flex justify-center gap-2">
                <Link
                  to="/assistant"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Start Chat
                </Link>
                <Link
                  to="/search"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Search className="h-3.5 w-3.5" /> Semantic Search
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.recentConversations.map((conv) => (
                <Link
                  key={conv.id}
                  to={`/assistant/${conv.id}`}
                  className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 -mx-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {conv.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {conv.messageCount} messages · Updated {formatRelativeTime(conv.updatedAt)}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                    Resume →
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
