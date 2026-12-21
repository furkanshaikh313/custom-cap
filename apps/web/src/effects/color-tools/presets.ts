import type { ParamValues } from "@/params";

/** A saved Adjust preset: every adjustment-category effect of a clip, in order. */
export interface AdjustPreset {
	id: string;
	name: string;
	effects: Array<{ type: string; params: ParamValues; enabled?: boolean }>;
}

const STORAGE_KEY = "opencut.adjust-presets";
const listeners = new Set<() => void>();

export function loadAdjustPresets(): AdjustPreset[] {
	if (typeof localStorage === "undefined") return [];
	try {
		const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

function store(presets: AdjustPreset[]) {
	localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
	for (const listener of listeners) listener();
}

export function saveAdjustPreset(preset: AdjustPreset) {
	store([...loadAdjustPresets().filter((existing) => existing.name !== preset.name), preset]);
}

export function deleteAdjustPreset(id: string) {
	store(loadAdjustPresets().filter((preset) => preset.id !== id));
}

export function onAdjustPresetsChange(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
