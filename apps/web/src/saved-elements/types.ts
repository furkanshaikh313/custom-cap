import type { SceneTracks } from "@/timeline/types";

/** Layers kept for use in any project. Their media files are stored next to it. */
export interface SavedElement {
	id: string;
	name: string;
	createdAt: number;
	/** In ticks, like everything on the timeline. */
	duration: number;
	/** A small picture. Sounds have none. */
	thumbnail?: string;
	/** A timeline of their own, starting at zero. */
	tracks: SceneTracks;
	/** The project format the layers were saved in. */
	version: number;
	/**
	 * Set when the user deletes it. The files go the next time the app opens,
	 * because clips placed from it in this session still play from them.
	 */
	removedAt?: number;
}
