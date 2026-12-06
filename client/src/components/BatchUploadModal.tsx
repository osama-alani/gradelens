import { useState } from 'react';
import { Loader2, Sparkles, Upload, X } from 'lucide-react';
import { extractExamBatch } from '../api/client';
import type { ApiSettings, BatchItemResult, CompressedImage, GroupSheet } from '../types';
import { formatError } from '../utils/errors';
import { compressImageFile } from '../utils/imageCompress';

interface BatchUploadModalProps {
  groups: GroupSheet[];
  settings: ApiSettings;
  nextBatchNumber: number;
  onBatchExtracted: (results: BatchItemResult[], imagesById: Record<string, CompressedImage>) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function BatchUploadModal({
  groups,
  settings,
  nextBatchNumber,
  onBatchExtracted,
  onOpenSettings,
  onClose,
}: BatchUploadModalProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSelectFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const sorted = Array.from(incoming).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    setFiles(sorted);
    setError(null);
  };

  const handleProcess = async () => {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);

    try {
      const compressed = new Array<CompressedImage>(files.length);
      let completed = 0;
      let cursor = 0;
      const workerCount = Math.min(4, files.length);

      setProgressText(`Preparing 0 of ${files.length} images...`);

      const worker = async () => {
        while (true) {
          const idx = cursor++;
          if (idx >= files.length) break;
          compressed[idx] = await compressImageFile(files[idx]);
          completed++;
          setProgressText(`Preparing ${completed} of ${files.length} images...`);
        }
      };

      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      setProgressText(
        `Extracting ${compressed.length} papers in parallel (${settings.concurrency}x workers via ${settings.model})...`,
      );
      const results = await extractExamBatch(compressed, groups, settings);

      const imagesById: Record<string, CompressedImage> = {};
      for (const img of compressed) {
        imagesById[img.id] = img;
      }

      onBatchExtracted(results, imagesById);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Scan Exam Batch #{nextBatchNumber}
            </h2>
            <p className="text-xs text-slate-500">
              Upload exam cover photos in order. AI reads Name, Group, numeric Mark & written Mark.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!busy) handleSelectFiles(e.dataTransfer.files);
            }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30"
          >
            <Upload className="mb-2 h-9 w-9 text-indigo-500" />
            <p className="text-sm font-semibold text-slate-800">
              Drop exam cover photos here or click to browse
            </p>
            <p className="mt-1 text-xs text-slate-500">
              JPG, PNG, HEIC supported • Compressed automatically for fast parallel extraction
            </p>
            <input
              type="file"
              multiple
              accept="image/*,.heic,.HEIC,.heif"
              disabled={busy}
              onChange={(e) => handleSelectFiles(e.target.files)}
              className="hidden"
            />
          </label>

          {files.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>{files.length} photo(s) queued (exact sequence preserved)</span>
                {!busy && (
                  <button
                    type="button"
                    onClick={() => setFiles([])}
                    className="text-rose-600 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="mt-2 max-h-28 overflow-y-auto text-xs text-slate-500">
                {files.map((f, idx) => (
                  <div key={f.name + idx} className="truncate py-0.5">
                    {idx + 1}. {f.name}
                  </div>
                ))}
              </div>
            </div>
          )}

          {busy && (
            <div className="flex items-center gap-2.5 rounded-xl bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-800 ring-1 ring-indigo-200">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
              <span>{progressText}</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-700 ring-1 ring-rose-200">
              <p>{error}</p>
              {error.toLowerCase().includes('api key') && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="mt-1.5 font-semibold underline"
                >
                  Open API Settings
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleProcess}
            disabled={busy || files.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Sparkles className="h-4 w-4" />
            {busy ? 'Extracting...' : `Extract ${files.length || ''} Paper(s)`}
          </button>
        </div>
      </div>
    </div>
  );
}
