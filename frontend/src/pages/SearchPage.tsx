import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Search as SearchIcon } from 'lucide-react';
import { aiService } from '../services/apiServices';
import type { SemanticSearchResponse } from '../types';
import { extractErrorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';

export function SearchPage() {
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SemanticSearchResponse | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      const res = await aiService.search({ query: query.trim(), limit: 15 });
      setResults(res);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Semantic search failed'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Semantic Search</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Search across your entire document library using natural language queries.
        </p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='e.g. "Find documents mentioning employee salary revisions"'
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-800 dark:bg-slate-900"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
        >
          {loading ? 'Searching...' : 'Search'}
        </button>
      </form>

      {results && (
        <div className="space-y-3">
          <p className="text-xs font-medium text-slate-500">
            Found {results.totalMatches} semantic match(es) for &ldquo;{results.query}&rdquo;
          </p>

          {!results.results.length ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              No matching document excerpts found above similarity threshold. Try broadening your query.
            </div>
          ) : (
            results.results.map((hit, idx) => (
              <div
                key={`${hit.documentId}-${hit.pageNumber}-${idx}`}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to={`/documents/${hit.documentId}`}
                    className="inline-flex items-center gap-2 text-base font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    <FileText className="h-4 w-4" />
                    {hit.documentTitle}
                  </Link>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      Page {hit.pageNumber}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {Math.round(hit.similarityScore * 100)}% match
                    </span>
                  </div>
                </div>
                {hit.sectionTitle && (
                  <p className="mt-1 text-xs font-medium text-slate-500">Section: {hit.sectionTitle}</p>
                )}
                <p className="mt-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {hit.snippet}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
