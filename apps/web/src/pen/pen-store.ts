import { create } from "zustand";

/** What the pen is doing in the preview. */
export type PenMode =
	| { kind: "draw" }
	| { kind: "edit"; trackId: string; elementId: string };

interface PenState {
	mode: PenMode | null;
	setMode: (mode: PenMode | null) => void;
}

export const usePenStore = create<PenState>()((set) => ({
	mode: null,
	setMode: (mode) => set({ mode }),
}));
