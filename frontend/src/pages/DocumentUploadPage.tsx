import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileUp, Trash2, UploadCloud } from 'lucide-react';
import { documentService } from '../services/apiServices';
import type { DocumentItem } from '../types';
import { formatBytes } from '../lib/format';
import { extractErrorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { StatusBadge } from '../components/StatusBadge';

export function DocumentUploadPage() {
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadedDocs, setUploadedDocs] = useState<DocumentItem[]>([]);
  const [error, setError] = useState('');

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const incoming = Array.from(files);
    setSelectedFiles((prev) => [...prev, ...incoming].slice(0, 10));
    setError('');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpload = async () => {
    if (!selectedFiles.length) return;
    setUploading(true);
    setProgress(0);
    setError('');
    try {
      const results = await documentService.upload(selectedFiles, setProgress);
      setUploadedDocs(results);
      setSelectedFiles([]);
      showToast(`Uploaded ${results.length} document(s) for processing`, 'success');
    } catch (err) {
      const msg = extractErrorMessage(err, 'Upload failed');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Upload Documents</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Supported formats: PDF, DOCX, and TXT (up to 25 MB per file, max 10 files per batch).
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
          dragging
            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
            : 'border-slate-300 bg-white hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-900'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          onChange={(e) => addFiles(e.target.files)}
          className="hidden"
          aria-label="Select document files"
        />
        <UploadCloud className="mx-auto h-10 w-10 text-indigo-500" />
        <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
          Drag and drop files here, or click to browse
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Text is automatically extracted, chunked with page references, and indexed with Gemini embeddings.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {selectedFiles.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold">Ready to Upload ({selectedFiles.length})</h2>
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {selectedFiles.map((file, idx) => (
              <li key={`${file.name}-${idx}`} className="flex items-center justify-between py-2.5 text-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileUp className="h-4 w-4 shrink-0 text-indigo-500" />
                  <span className="truncate font-medium">{file.name}</span>
                  <span className="shrink-0 text-xs text-slate-400">{formatBytes(file.size)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(idx)}
                  aria-label={`Remove ${file.name}`}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-slate-800"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>

          {uploading && (
            <div className="mt-4">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-full bg-indigo-600 transition-all" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-1 text-xs text-slate-500">Uploading... {progress}%</p>
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              disabled={uploading}
              onClick={handleUpload}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              {uploading ? 'Uploading...' : 'Start Upload & Processing'}
            </button>
          </div>
        </div>
      )}

      {uploadedDocs.length > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm dark:border-emerald-900/40 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
            <h2 className="text-sm font-semibold">Upload Queued Successfully</h2>
          </div>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {uploadedDocs.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between py-2.5 text-sm">
                <Link to={`/documents/${doc.id}`} className="font-medium hover:text-indigo-600">
                  {doc.title}
                </Link>
                <StatusBadge status={doc.status} />
              </div>
            ))}
          </div>
          <Link
            to="/documents"
            className="mt-4 inline-block text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Go to Document Library →
          </Link>
        </div>
      )}
    </div>
  );
}
