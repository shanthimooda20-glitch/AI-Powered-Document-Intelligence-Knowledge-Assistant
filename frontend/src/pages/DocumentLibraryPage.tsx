import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  Eye,
  FileText,
  GitCompare,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { aiService, documentService } from '../services/apiServices';
import type { CompareResponse, DocumentItem, DocumentStatus } from '../types';
import { formatBytes, formatDateTime } from '../lib/format';
import { extractErrorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { StatusBadge } from '../components/StatusBadge';
import { Skeleton } from '../components/Skeleton';

export function DocumentLibraryPage() {
  const { showToast } = useToast();

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | ''>('');
  const [loading, setLoading] = useState(true);

  const [renamingDoc, setRenamingDoc] = useState<DocumentItem | null>(null);
  const [renameTitle, setRenameTitle] = useState('');

  const [compareOpen, setCompareOpen] = useState(false);
  const [firstDocId, setFirstDocId] = useState('');
  const [secondDocId, setSecondDocId] = useState('');
  const [focusTopic, setFocusTopic] = useState('');
  const [comparing, setComparing] = useState(false);
  const [compareResult, setCompareResult] = useState<CompareResponse | null>(null);

  const fetchDocuments = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await documentService.list({ page, size: 12, search, status: statusFilter });
        setDocuments(res.content);
        setTotalPages(res.totalPages);
      } catch (err) {
        if (!silent) showToast(extractErrorMessage(err, 'Failed to load documents'), 'error');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [page, search, statusFilter, showToast]
  );

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  // Poll automatically while any document is still processing
  useEffect(() => {
    const hasPending = documents.some((d) => d.status === 'UPLOADED' || d.status === 'PROCESSING');
    if (!hasPending) return;
    const timer = window.setInterval(() => fetchDocuments(true), 3000);
    return () => window.clearInterval(timer);
  }, [documents, fetchDocuments]);

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingDoc || !renameTitle.trim()) return;
    try {
      const updated = await documentService.rename(renamingDoc.id, renameTitle.trim());
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setRenamingDoc(null);
      showToast('Document renamed', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleDelete = async (doc: DocumentItem) => {
    if (!window.confirm(`Delete "${doc.title}"? This removes its chunks and vector embeddings.`)) return;
    try {
      await documentService.remove(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      showToast('Document deleted', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleRetry = async (doc: DocumentItem) => {
    try {
      await documentService.retry(doc.id);
      showToast('Reprocessing started', 'info');
      fetchDocuments(true);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleDownload = async (doc: DocumentItem) => {
    try {
      await documentService.download(doc.id, doc.originalFilename);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Download failed'), 'error');
    }
  };

  const completedDocs = documents.filter((d) => d.status === 'COMPLETED');

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstDocId || !secondDocId) return;
    setComparing(true);
    setCompareResult(null);
    try {
      const res = await aiService.compare({
        firstDocumentId: firstDocId,
        secondDocumentId: secondDocId,
        focusTopic: focusTopic.trim() || undefined,
      });
      setCompareResult(res);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Comparison failed'), 'error');
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            My Documents
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage, preview, download, and compare your uploaded files.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={completedDocs.length < 2}
            onClick={() => {
              setFirstDocId(completedDocs[0]?.id || '');
              setSecondDocId(completedDocs[1]?.id || '');
              setCompareResult(null);
              setCompareOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <GitCompare className="h-4 w-4 text-indigo-500" /> Compare Documents
          </button>
          <Link
            to="/upload"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
          >
            <Upload className="h-4 w-4" /> Upload
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(0);
              setSearch(e.target.value);
            }}
            placeholder="Filter documents by title or filename..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-900"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(0);
            setStatusFilter(e.target.value as DocumentStatus | '');
          }}
          aria-label="Filter by status"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="">All Statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="PROCESSING">Processing</option>
          <option value="UPLOADED">Uploaded</option>
          <option value="FAILED">Failed</option>
        </select>
      </div>

      {/* Document Grid / List */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
      ) : !documents.length ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <FileText className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-medium text-slate-900 dark:text-slate-100">
            No matching documents
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Upload PDF, DOCX, or TXT files to start building your AI knowledge library.
          </p>
          <Link
            to="/upload"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Upload className="h-4 w-4" /> Upload Documents
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      to={`/documents/${doc.id}`}
                      className="block truncate text-base font-semibold text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                    >
                      {doc.title}
                    </Link>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {doc.originalFilename}
                    </p>
                  </div>
                  <StatusBadge status={doc.status} />
                </div>

                {doc.errorMessage && (
                  <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                    {doc.errorMessage}
                  </p>
                )}

                <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
                  <div>
                    <dt className="text-slate-500">Size</dt>
                    <dd className="font-medium">{formatBytes(doc.fileSize)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Pages</dt>
                    <dd className="font-medium">{doc.pageCount || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Chunks</dt>
                    <dd className="font-medium">{doc.chunkCount || '—'}</dd>
                  </div>
                </dl>
                <p className="mt-2 text-[11px] text-slate-400">
                  Uploaded {formatDateTime(doc.createdAt)}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                <Link
                  to={`/documents/${doc.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  <Eye className="h-3.5 w-3.5" /> Preview & Summarize
                </Link>

                <div className="flex items-center gap-1">
                  {doc.status === 'FAILED' && (
                    <button
                      type="button"
                      onClick={() => handleRetry(doc)}
                      title="Retry processing"
                      className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingDoc(doc);
                      setRenameTitle(doc.title);
                    }}
                    title="Rename document"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(doc)}
                    title="Download original file"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc)}
                    title="Delete document"
                    className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium disabled:opacity-50 dark:border-slate-800"
          >
            Previous
          </button>
          <span className="text-xs text-slate-500">
            Page {page + 1} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium disabled:opacity-50 dark:border-slate-800"
          >
            Next
          </button>
        </div>
      )}

      {/* Rename Modal */}
      {renamingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold">Rename Document</h2>
            <form onSubmit={handleRename} className="mt-4 space-y-4">
              <input
                type="text"
                required
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenamingDoc(null)}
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

      {/* Compare Two Documents Modal */}
      {compareOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Compare Two Documents</h2>
              <button type="button" onClick={() => setCompareOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCompare} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Document A</label>
                  <select
                    value={firstDocId}
                    onChange={(e) => setFirstDocId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {completedDocs.map((d) => (
                      <option key={d.id} value={d.id}>{d.title}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Document B</label>
                  <select
                    value={secondDocId}
                    onChange={(e) => setSecondDocId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {completedDocs.map((d) => (
                      <option key={d.id} value={d.id}>{d.title}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Focus Topic (optional)
                </label>
                <input
                  type="text"
                  value={focusTopic}
                  onChange={(e) => setFocusTopic(e.target.value)}
                  placeholder="e.g. payment terms, leave policy, liability clauses"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={comparing || firstDocId === secondDocId}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {comparing ? 'Analyzing Differences...' : 'Run AI Comparison'}
              </button>
            </form>

            {compareResult && (
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <h3 className="text-sm font-semibold">
                  {compareResult.firstDocumentTitle} vs. {compareResult.secondDocumentTitle}
                </h3>
                <div className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {compareResult.comparison}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
