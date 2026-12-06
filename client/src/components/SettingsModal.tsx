import { useState } from 'react';
import { Eye, EyeOff, KeyRound, X } from 'lucide-react';
import type { ApiSettings, VisionProvider } from '../types';

interface SettingsModalProps {
  settings: ApiSettings;
  hasEnvKey: { gemini: boolean; openai: boolean };
  onSave: (next: ApiSettings) => void;
  onClose: () => void;
}

const MODEL_OPTIONS: Record<VisionProvider, Array<{ id: string; label: string }>> = {
  gemini: [
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Fast & Recommended)' },
    { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
    { id: 'gemini-3.5-pro', label: 'Gemini 3.5 Pro (Highest Accuracy)' },
  ],
  openai: [
    { id: 'gpt-4o-mini', label: 'GPT-4o mini (Fast & Cost-Effective)' },
    { id: 'gpt-4o', label: 'GPT-4o (High Accuracy)' },
  ],
};

const CUSTOM_OPTION = '__custom__';

export function SettingsModal({ settings, hasEnvKey, onSave, onClose }: SettingsModalProps) {
  const [draft, setDraft] = useState<ApiSettings>(settings);
  const [showKey, setShowKey] = useState(false);

  const presetIds = MODEL_OPTIONS[draft.provider].map((m) => m.id);
  const isCustomModel = !presetIds.includes(draft.model);

  const handleProviderChange = (provider: VisionProvider) => {
    setDraft((prev) => ({
      ...prev,
      provider,
      model: MODEL_OPTIONS[provider][0].id,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...draft,
      model: draft.model.trim() || MODEL_OPTIONS[draft.provider][0].id,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">API & Processing Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Vision AI Provider
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['gemini', 'openai'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleProviderChange(p)}
                  className={`rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition ${
                    draft.provider === p
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div>{p === 'gemini' ? 'Google Gemini' : 'OpenAI'}</div>
                  <div className="text-xs font-normal text-slate-500">
                    {p === 'gemini' ? 'Best speed & handwriting OCR' : 'GPT-4o Vision API'}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Model
            </label>
            <select
              value={isCustomModel ? CUSTOM_OPTION : draft.model}
              onChange={(e) => {
                const val = e.target.value;
                setDraft({
                  ...draft,
                  model: val === CUSTOM_OPTION ? '' : val,
                });
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              {MODEL_OPTIONS[draft.provider].map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              <option value={CUSTOM_OPTION}>Custom model ID...</option>
            </select>
            {isCustomModel && (
              <input
                type="text"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                placeholder={
                  draft.provider === 'gemini' ? 'e.g. gemini-3.5-flash-lite' : 'e.g. gpt-4o'
                }
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {draft.provider === 'gemini' ? 'Gemini API Key' : 'OpenAI API Key'}
              </label>
              {hasEnvKey[draft.provider] && (
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  Server .env key detected
                </span>
              )}
            </div>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder={
                  hasEnvKey[draft.provider]
                    ? 'Optional (leave blank to use server .env key)'
                    : draft.provider === 'gemini'
                      ? 'AIza...'
                      : 'sk-...'
                }
                className="w-full rounded-xl border border-slate-200 py-2 pl-3 pr-10 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Stored locally in your browser (localStorage). Sent directly to your local server only during extraction.
            </p>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Parallel Extraction Workers
              </label>
              <span className="text-xs font-semibold text-indigo-600">{draft.concurrency}x</span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              value={draft.concurrency}
              onChange={(e) => setDraft({ ...draft, concurrency: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
            <p className="text-xs text-slate-500">
              Higher concurrency processes batches of 20–35 papers in seconds. Recommended: 5.
            </p>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Google OAuth Client ID (Optional, for 1-click Google Sheets export)
            </label>
            <input
              type="text"
              value={draft.googleClientId}
              onChange={(e) => setDraft({ ...draft, googleClientId: e.target.value })}
              placeholder="123456789-xxxx.apps.googleusercontent.com"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
