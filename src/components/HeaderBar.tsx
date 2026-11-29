import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Clock,
  Dna,
  Download,
  FilePlus2,
  FolderOpen,
  Redo2,
  Save,
  Settings,
  Sparkles,
  Table2,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useT } from '../i18n/translations';
import { RecentProjectEntry } from '../services/recentProjects';
import { AppTab, useProjectStore } from '../store/useProjectStore';

export interface HeaderBarProps {
  onOpenProject: () => void;
  onSaveProject: () => void;
  onOpenExport: () => void;
  onOpenSettings: () => void;
  recentProjects: RecentProjectEntry[];
  lastAutoSavedAt: string | null;
  onLoadRecentProject: (entry: RecentProjectEntry) => void;
  onDeleteRecentProject: (id: string) => void;
  onClearRecentProjects: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  onOpenProject,
  onSaveProject,
  onOpenExport,
  onOpenSettings,
  recentProjects,
  lastAutoSavedAt,
  onLoadRecentProject,
  onDeleteRecentProject,
  onClearRecentProjects,
}) => {
  const { lang, t } = useT();
  const [recentOpen, setRecentOpen] = useState(false);
  const recentMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!recentOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (recentMenuRef.current && !recentMenuRef.current.contains(e.target as Node)) {
        setRecentOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [recentOpen]);

  const formatShortTime = (iso: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(lang === 'tr' ? 'tr-TR' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };
  const setLanguage = useProjectStore((s) => s.setLanguage);
  const activeTab = useProjectStore((s) => s.activeTab);
  const setActiveTab = useProjectStore((s) => s.setActiveTab);
  const gene = useProjectStore((s) => s.geneStructure);
  const mutationCount = useProjectStore((s) => s.mutations.length);
  const undoStack = useProjectStore((s) => s.undoStack);
  const redoStack = useProjectStore((s) => s.redoStack);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const newEmptyProject = useProjectStore((s) => s.newEmptyProject);
  const loadSampleProject = useProjectStore((s) => s.loadSampleProject);

  const tabs: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'data', label: t.tabData, icon: <Table2 className="w-4 h-4" /> },
    { id: 'gene', label: t.tabGene, icon: <Dna className="w-4 h-4" /> },
    { id: 'chart', label: t.tabChart, icon: <BarChart3 className="w-4 h-4" /> },
  ];

  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between shrink-0 shadow-sm z-20">
      {/* Left: Brand & Gene Badge */}
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-sm">
          <Dna className="w-5 h-5" />
        </div>
        <div className="leading-tight">
          <div className="font-bold text-slate-900 text-sm tracking-tight flex items-center gap-1.5">
            MutMap Studio
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
              v1.0
            </span>
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <span>
              <span className="font-semibold text-slate-700">{gene.geneSymbol}</span>
              {' · '}
              {gene.proteinLengthAa} aa / {gene.cdnaLengthBp} bp · {mutationCount}{' '}
              {t.mutationsWord}
            </span>
            {lastAutoSavedAt && (
              <span
                className="hidden 2xl:inline text-[10px] px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200"
                title={lastAutoSavedAt}
              >
                {t.autoSavedBadge(formatShortTime(lastAutoSavedAt))}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Center: Workflow Stepper Tabs */}
      <nav className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                isActive
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Actions & Language Switcher */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center border-r border-slate-200 pr-2 mr-1 gap-1">
          <button
            type="button"
            onClick={undo}
            disabled={undoStack.length === 0}
            title={t.undoTitle}
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={redoStack.length === 0}
            title={t.redoTitle}
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={newEmptyProject}
          title={t.newProjectTitle}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 border border-transparent hover:border-slate-200"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{t.newProject}</span>
        </button>

        <button
          type="button"
          onClick={loadSampleProject}
          title={t.sampleDataTitle}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{t.sampleData}</span>
        </button>

        {/* Recent Projects / Auto-Save Menu */}
        <div className="relative" ref={recentMenuRef}>
          <button
            type="button"
            onClick={() => setRecentOpen((v) => !v)}
            title={t.recentProjectsTitle}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200"
          >
            <Clock className="w-3.5 h-3.5 text-indigo-600" />
            <span className="hidden lg:inline">{t.recentProjectsBtn}</span>
          </button>

          {recentOpen && (
            <div className="absolute right-0 mt-1.5 w-80 bg-white rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-800">{t.recentProjectsTitle}</div>
                  {lastAutoSavedAt && (
                    <div className="text-[10px] text-emerald-700">
                      {t.autoSavedBadge(formatShortTime(lastAutoSavedAt))}
                    </div>
                  )}
                </div>
                {recentProjects.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearRecentProjects}
                    className="text-[11px] text-slate-500 hover:text-red-600"
                  >
                    {t.clearAllBtn}
                  </button>
                )}
              </div>

              {recentProjects.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  {t.noRecentProjects}
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {recentProjects.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-3 py-2 hover:bg-indigo-50/60 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onLoadRecentProject(entry);
                          setRecentOpen(false);
                        }}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          {entry.projectName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          <span className="font-semibold text-indigo-700">{entry.geneSymbol}</span>
                          {' · '}
                          {entry.mutationCount} {t.mutationsWord} · {formatShortTime(entry.savedAt)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRecentProject(entry.id)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                        title={t.deleteRecentTitle}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenProject}
          title={t.openTitle}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{t.open}</span>
        </button>

        <button
          type="button"
          onClick={onSaveProject}
          title={t.saveTitle}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{t.save}</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t.exportBtn}</span>
        </button>

        {/* TR / EN Language Switcher */}
        <div
          className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[11px] font-semibold"
          title="Dil / Language"
        >
          <button
            type="button"
            onClick={() => setLanguage('tr')}
            className={`px-1.5 py-1 rounded transition-colors ${
              lang === 'tr'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            TR
          </button>
          <button
            type="button"
            onClick={() => setLanguage('en')}
            className={`px-1.5 py-1 rounded transition-colors ${
              lang === 'en'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            EN
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          title={t.aiSettingsTitle}
          className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
