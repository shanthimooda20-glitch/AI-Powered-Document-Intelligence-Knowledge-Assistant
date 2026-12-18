import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Sparkles } from 'lucide-react';
import { aiService, documentService } from '../services/apiServices';
import type { DocumentItem, DocumentPreview, SummarizeResponse, SummaryType } from '../types';
import { formatBytes, formatDateTime } from '../lib/format';
import { extractErrorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { StatusBadge } from '../components/StatusBadge';
import { Skeleton } from '../components/Skeleton';

const SUMMARY_OPTIONS: Array<{ value: SummaryType; label: string }> = [
  { value: 'SHORT', label: 'Short Summary' },
  { value: 'DETAILED', label: 'Detailed Summary' },
  { value: 'KEY_POINTS', label: 'Key Points' },
  { value: 'IMPORTANT_DATES', label: 'Important Dates' },
  { value: 'ENTITIES', label: 'Names & Entities' },
  { value: 'ACTION_ITEMS', label: 'Action Items' },
  { value: 'RISK_CLAUSES', label: 'Risk Factors & Clauses' },
];

export function DocumentPreviewPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();

  const [doc, setDoc] = useState<DocumentItem | null>(null);
  const [preview, setPreview] = useState<DocumentPreview | null>(null);
  const [loading, setLoading] = useState(true);

  const [summaryType, setSummaryType] = useState<SummaryType>('SHORT');
  const [summarizing, setSummarizing] = useState(false);
  const [summaryResult, setSummaryResult] = useState<SummarizeResponse | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([documentService.get(id), documentService.preview(id)])
      .then(([docData, previewData]) => {
        setDoc(docData);
        setPreview(previewData);
      })
      .catch((err) => showToast(extractErrorMessage(err, 'Failed to load document'), 'error'))
      .finally(() => setLoading(false));
  }, [id, showToast]);

  const handleSummarize = async () => {
    if (!id) return;
    setSummarizing(true);
    try {
      const res = await aiService.summarize(id, summaryType);
      setSummaryResult(res);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Summarization failed'), 'error');
    } finally {
      setSummarizing(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  if (!doc || !preview) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm text-slate-600 dark:text-slate-400">Document not found.</p>
        <Link to="/documents" className="mt-4 inline-block text-sm font-medium text-indigo-600">
          Back to Documents
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Link to="/documents" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Library
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{doc.title}</h1>
            <StatusBadge status={doc.status} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {doc.originalFilename} · {formatBytes(doc.fileSize)} · {doc.pageCount} pages · {doc.wordCount} words · Uploaded {formatDateTime(doc.createdAt)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => documentService.download(doc.id, doc.originalFilename)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <Download className="h-4 w-4" /> Download Original
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Extracted Page Chunks */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold">Extracted Document Content</h2>
            {!preview.chunks.length ? (
              <p className="mt-4 text-sm text-slate-500">
                No extracted text available yet. Status: {doc.status}.
              </p>
            ) : (
              <div className="mt-4 max-h-[68vh] space-y-4 overflow-y-auto pr-1">
                {preview.chunks.map((chunk) => (
                  <div
                    key={chunk.chunkId}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                        Page {chunk.pageNumber}
                      </span>
                      {chunk.sectionTitle && <span className="truncate">{chunk.sectionTitle}</span>}
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {chunk.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* AI Summarizer */}
        <div className="lg:col-span-5">
          <div className="sticky top-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-500" />
              <h2 className="text-base font-semibold">AI Document Summarizer</h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Generate structured summaries grounded in this document&apos;s extracted text.
            </p>

            <div className="mt-4 space-y-3">
              <label htmlFor="summary-type" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Summary Type
              </label>
              <select
                id="summary-type"
                value={summaryType}
                onChange={(e) => setSummaryType(e.target.value as SummaryType)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {SUMMARY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={summarizing || doc.status !== 'COMPLETED'}
                onClick={handleSummarize}
                className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {summarizing ? 'Generating Summary...' : 'Generate AI Summary'}
              </button>
            </div>

            {summaryResult && (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    {SUMMARY_OPTIONS.find((o) => o.value === summaryResult.summaryType)?.label}
                  </span>
                  {summaryResult.tokensUsed > 0 && (
                    <span className="text-[11px] text-slate-400">{summaryResult.tokensUsed} tokens</span>
                  )}
                </div>
                <div className="max-h-96 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {summaryResult.summary}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
