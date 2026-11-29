import { ProjectFile, ProjectFileSchema } from '../types/schema';

export const AUTOSAVE_STORAGE_KEY = 'mutmap_studio_autosave_v1';
export const RECENT_PROJECTS_STORAGE_KEY = 'mutmap_studio_recent_v1';
export const MAX_RECENT_PROJECTS = 10;

export interface RecentProjectEntry {
  id: string;
  projectName: string;
  geneSymbol: string;
  mutationCount: number;
  savedAt: string;
  project: ProjectFile;
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function makeRecentId(project: ProjectFile): string {
  const sym = (project.geneStructure.geneSymbol || 'GENE').trim().toUpperCase();
  const name = (project.metadata.projectName || 'Project').trim().toLowerCase();
  return `${sym}::${name}`;
}

export function saveAutoSaveSnapshot(project: ProjectFile): string | null {
  const storage = getStorage();
  if (!storage) return null;
  const savedAt = new Date().toISOString();
  try {
    storage.setItem(
      AUTOSAVE_STORAGE_KEY,
      JSON.stringify({ savedAt, project }),
    );
    return savedAt;
  } catch {
    return null;
  }
}

export function loadAutoSaveSnapshot(): {
  project: ProjectFile;
  savedAt: string;
} | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(AUTOSAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsedWrap = JSON.parse(raw) as { savedAt?: string; project?: unknown };
    const validated = ProjectFileSchema.safeParse(parsedWrap.project ?? parsedWrap);
    if (!validated.success) return null;
    return {
      project: validated.data,
      savedAt:
        typeof parsedWrap.savedAt === 'string'
          ? parsedWrap.savedAt
          : validated.data.metadata.updatedAt,
    };
  } catch {
    return null;
  }
}

export function listRecentProjects(): RecentProjectEntry[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const valid: RecentProjectEntry[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const parsed = ProjectFileSchema.safeParse(item.project);
      if (!parsed.success) continue;
      valid.push({
        id: typeof item.id === 'string' ? item.id : makeRecentId(parsed.data),
        projectName: parsed.data.metadata.projectName,
        geneSymbol: parsed.data.geneStructure.geneSymbol,
        mutationCount: parsed.data.mutations.length,
        savedAt:
          typeof item.savedAt === 'string'
            ? item.savedAt
            : parsed.data.metadata.updatedAt,
        project: parsed.data,
      });
    }
    return valid;
  } catch {
    return [];
  }
}

export function upsertRecentProject(project: ProjectFile): RecentProjectEntry[] {
  const storage = getStorage();
  const existing = listRecentProjects();
  const id = makeRecentId(project);
  const entry: RecentProjectEntry = {
    id,
    projectName: project.metadata.projectName,
    geneSymbol: project.geneStructure.geneSymbol,
    mutationCount: project.mutations.length,
    savedAt: new Date().toISOString(),
    project,
  };
  const next = [entry, ...existing.filter((e) => e.id !== id)].slice(
    0,
    MAX_RECENT_PROJECTS,
  );
  if (storage) {
    // Try saving; if quota exceeded, trim oldest entries until it fits
    for (let cap = next.length; cap >= 1; cap--) {
      try {
        storage.setItem(
          RECENT_PROJECTS_STORAGE_KEY,
          JSON.stringify(next.slice(0, cap)),
        );
        return next.slice(0, cap);
      } catch {
        // retry smaller list
      }
    }
  }
  return next;
}

export function removeRecentProject(id: string): RecentProjectEntry[] {
  const storage = getStorage();
  const next = listRecentProjects().filter((e) => e.id !== id);
  if (storage) {
    try {
      storage.setItem(RECENT_PROJECTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function clearRecentProjects(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(RECENT_PROJECTS_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
