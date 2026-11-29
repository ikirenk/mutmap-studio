import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  PlugZap,
  X,
} from 'lucide-react';
import { useT } from '../i18n/translations';
import { resolveOpenAICompletionsUrl, testAIConnection } from '../services/ai/parser';
import { useProjectStore } from '../store/useProjectStore';
import {
  AIProvider,
  AISettings,
  GEMINI_MODELS,
  OPENAI_MODELS,
  OPENROUTER_MODELS,
} from '../types/schema';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  onNotify,
}) => {
  const { t } = useT();
  const aiSettings = useProjectStore((s) => s.aiSettings);
  const saveAISettingsToDisk = useProjectStore((s) => s.saveAISettingsToDisk);

  const [draft, setDraft] = useState<AISettings>(aiSettings);
  const [showKey, setShowKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(
    null,
  );

  useEffect(() => {
    if (isOpen) {
      setDraft(aiSettings);
      setTestResult(null);
    }
  }, [isOpen, aiSettings]);

  if (!isOpen) return null;

  const presets =
    draft.provider === 'gemini'
      ? GEMINI_MODELS
      : draft.provider === 'openai'
        ? OPENAI_MODELS
        : OPENROUTER_MODELS;
  const activeKey =
    draft.provider === 'gemini'
      ? draft.geminiApiKey
      : draft.provider === 'openai'
        ? draft.openaiApiKey
        : draft.openrouterApiKey;

  const handleProviderChange = (provider: AIProvider) => {
    const defaultModel =
      provider === 'gemini'
        ? GEMINI_MODELS[0].id
        : provider === 'openai'
          ? OPENAI_MODELS[0].id
          : OPENROUTER_MODELS[0].id;
    setDraft((prev) => ({
      ...prev,
      provider,
      model: defaultModel,
    }));
    setTestResult(null);
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await testAIConnection(draft);
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async () => {
    await saveAISettingsToDisk(draft);
    onNotify(t.settingsSavedMsg, 'success');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-indigo-600" />
            {t.settingsTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
          {/* Provider */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">
              {t.apiProviderLabel}
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleProviderChange('gemini')}
                className={`py-2 px-2.5 rounded-lg border font-semibold ${
                  draft.provider === 'gemini'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Google Gemini
              </button>
              <button
                type="button"
                onClick={() => handleProviderChange('openai')}
                className={`py-2 px-2.5 rounded-lg border font-semibold ${
                  draft.provider === 'openai'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                OpenAI
              </button>
              <button
                type="button"
                onClick={() => handleProviderChange('openrouter')}
                className={`py-2 px-2.5 rounded-lg border font-semibold ${
                  draft.provider === 'openrouter'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                OpenRouter
              </button>
            </div>
          </div>

          {/* API Key */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {draft.provider === 'gemini'
                ? t.geminiKeyLabel
                : draft.provider === 'openai'
                  ? t.openaiKeyLabel
                  : t.openrouterKeyLabel}
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={activeKey}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev.provider === 'gemini'
                      ? { ...prev, geminiApiKey: e.target.value }
                      : prev.provider === 'openai'
                        ? { ...prev, openaiApiKey: e.target.value }
                        : { ...prev, openrouterApiKey: e.target.value },
                  )
                }
                placeholder={
                  draft.provider === 'gemini'
                    ? 'AIzaSy...'
                    : draft.provider === 'openai'
                      ? 'sk-...'
                      : 'sk-or-v1-...'
                }
                className="w-full pl-3 pr-9 py-2 border border-slate-300 rounded-lg font-mono text-xs focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">{t.keyStorageHint}</p>
          </div>

          {/* Custom OpenAI URL */}
          {draft.provider === 'openai' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-slate-700">
                  {t.customOpenAiUrlLabel}
                </label>
                {draft.openaiBaseUrl.trim() && (
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, openaiBaseUrl: '' }))}
                    className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800"
                  >
                    {t.defaultBtn}
                  </button>
                )}
              </div>
              <input
                type="url"
                value={draft.openaiBaseUrl}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, openaiBaseUrl: e.target.value }))
                }
                placeholder="https://api.openai.com/v1/chat/completions"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs focus:outline-none focus:border-indigo-500"
              />
              {(() => {
                try {
                  const preview = resolveOpenAICompletionsUrl(draft.openaiBaseUrl);
                  return (
                    <p className="text-[11px] text-slate-500 mt-1 truncate">
                      {t.targetEndpointLabel}{' '}
                      <span className="font-mono text-slate-700">{preview}</span>
                    </p>
                  );
                } catch (err) {
                  return (
                    <p className="text-[11px] text-red-600 mt-1">
                      {err instanceof Error ? err.message : String(err)}
                    </p>
                  );
                }
              })()}
            </div>
          )}

          {/* Model Selection */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-700">
              {t.modelSelectLabel}
            </label>
            <select
              value={presets.some((m) => m.id === draft.model) ? draft.model : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  setDraft((prev) => ({ ...prev, model: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {presets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              <option value="__custom__">{t.customModelOption}</option>
            </select>

            <input
              type="text"
              value={draft.model}
              onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
              placeholder="gemini-2.5-flash, gpt-4o-mini, anthropic/claude-3.5-sonnet"
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono text-xs"
            />
          </div>

          {/* Single-Prompt Mode & Request Timeout */}
          <div className="border-t border-slate-100 pt-3 space-y-3">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start justify-between gap-3">
              <label className="flex items-start gap-2 cursor-pointer flex-1">
                <input
                  type="checkbox"
                  checked={Boolean(draft.singlePromptMode)}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      singlePromptMode: e.target.checked,
                    }))
                  }
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-semibold text-slate-800">
                    {t.singlePromptModeLabel}
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    {t.singlePromptModeHint}
                  </span>
                </span>
              </label>

              <div className="w-28 shrink-0">
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.requestTimeoutLabel}
                </label>
                <input
                  type="number"
                  min={15}
                  max={600}
                  step={15}
                  value={draft.requestTimeoutSec ?? 120}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      requestTimeoutSec: Math.max(
                        15,
                        Math.min(600, parseInt(e.target.value, 10) || 120),
                      ),
                    }))
                  }
                  className="w-full px-2.5 py-1 border border-slate-300 rounded-md font-mono bg-white"
                />
              </div>
            </div>

            {/* Chunking Params */}
            <div
              className={`grid grid-cols-3 gap-3 transition-opacity ${
                draft.singlePromptMode ? 'opacity-45 pointer-events-none' : ''
              }`}
            >
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {t.chunkMaxLinesLabel}
                </label>
                <input
                  type="number"
                  min={5}
                  max={80}
                  disabled={Boolean(draft.singlePromptMode)}
                  value={draft.chunkMaxLines}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      chunkMaxLines: Math.max(5, parseInt(e.target.value, 10) || 25),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {t.chunkMaxCharsLabel}
                </label>
                <input
                  type="number"
                  min={800}
                  max={12000}
                  step={200}
                  disabled={Boolean(draft.singlePromptMode)}
                  value={draft.chunkMaxChars ?? 3200}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      chunkMaxChars: Math.max(
                        800,
                        Math.min(12000, parseInt(e.target.value, 10) || 3200),
                      ),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {t.chunkOverlapLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  disabled={Boolean(draft.singlePromptMode)}
                  value={draft.chunkOverlapLines}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      chunkOverlapLines: Math.max(
                        0,
                        Math.min(5, parseInt(e.target.value, 10) || 0),
                      ),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
            </div>
          </div>

          {testResult && (
            <div
              className={`p-2.5 rounded-lg border flex items-start gap-2 ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <button
            type="button"
            onClick={handleTest}
            disabled={isTesting || !activeKey.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-45"
          >
            {isTesting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PlugZap className="w-3.5 h-3.5 text-indigo-600" />
            )}
            {t.testConnBtn}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-200"
            >
              {t.cancelBtn}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm"
            >
              {t.saveBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
