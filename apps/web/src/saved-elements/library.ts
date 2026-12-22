import type { MediaAsset } from "@/media/types";
import { IndexedDBAdapter } from "@/services/storage/indexeddb-adapter";
import { storageService } from "@/services/storage/service";
import type { SavedElement } from "./types";

/** Media files are stored the way a project's are, under a name of their own. */
const mediaKey = (id: string) => `saved-${id}`;

class SavedElementsLibrary {
	private storage = new IndexedDBAdapter<SavedElement>({
		dbName: "video-editor-saved-elements",
		storeName: "elements",
	});
	private elements: SavedElement[] = [];
	private loading: Promise<void> | null = null;
	private listeners = new Set<() => void>();

	load(): Promise<void> {
		this.loading ??= this.loadStored().catch((error) => {
			console.error("Failed to load saved elements:", error);
			this.loading = null;
		});
		return this.loading;
	}

	/** Newest first. The same array until something changes. */
	getAll(): SavedElement[] {
		return this.elements;
	}

	async add({
		element,
		media,
	}: {
		element: SavedElement;
		media: MediaAsset[];
	}): Promise<void> {
		await this.load();
		const projectId = mediaKey(element.id);
		try {
			for (const mediaAsset of media) {
				await storageService.saveMediaAsset({ projectId, mediaAsset });
			}
			await this.storage.set({ key: element.id, value: element });
		} catch (error) {
			await storageService.deleteProjectMedia({ projectId }).catch(() => {});
			throw error;
		}
		this.update([element, ...this.elements]);
	}

	loadMedia({ id }: { id: string }): Promise<MediaAsset[]> {
		return storageService.loadAllMediaAssets({ projectId: mediaKey(id) });
	}

	async rename({ id, name }: { id: string; name: string }): Promise<void> {
		const element = this.elements.find((item) => item.id === id);
		if (!element) return;
		const renamed = { ...element, name };
		await this.storage.set({ key: id, value: renamed });
		this.update(this.elements.map((item) => (item.id === id ? renamed : item)));
	}

	async remove({ id }: { id: string }): Promise<void> {
		const element = this.elements.find((item) => item.id === id);
		if (!element) return;
		await this.storage.set({
			key: id,
			value: { ...element, removedAt: Date.now() },
		});
		this.update(this.elements.filter((item) => item.id !== id));
	}

	/** Undoes `remove`. */
	async restore(element: SavedElement): Promise<void> {
		await this.storage.set({ key: element.id, value: element });
		this.update([...this.elements, element]);
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private async loadStored(): Promise<void> {
		const stored = await this.storage.getAll();
		this.update(stored.filter(({ removedAt }) => removedAt === undefined));
		await Promise.all(
			stored
				.filter(({ removedAt }) => removedAt !== undefined)
				.map(async ({ id }) => {
					await storageService.deleteProjectMedia({ projectId: mediaKey(id) });
					await this.storage.remove(id);
				}),
		);
	}

	private update(elements: SavedElement[]): void {
		this.elements = [...elements].sort((a, b) => b.createdAt - a.createdAt);
		for (const listener of this.listeners) listener();
	}
}

export const savedElements = new SavedElementsLibrary();
