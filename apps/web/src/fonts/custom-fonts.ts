import { IndexedDBAdapter } from "@/services/storage/indexeddb-adapter";
import { readFontFace, type FontFacts } from "./font-file";

/** One font file the user brought in. */
export interface CustomFont extends FontFacts {
	id: string;
	fileName: string;
	data: ArrayBuffer;
	addedAt: number;
}

export interface FontImportResult {
	/** Families that can now be used, without repeats. */
	families: string[];
	failed: Array<{ fileName: string; reason: string }>;
}

/** The user's own fonts. They live in this browser and work in every project. */
class CustomFonts {
	private storage = new IndexedDBAdapter<CustomFont>({
		dbName: "video-editor-fonts",
		storeName: "fonts",
	});
	private fonts = new Map<string, { font: CustomFont; face: FontFace }>();
	private families: string[] = [];
	private loading: Promise<void> | null = null;
	private listeners = new Set<() => void>();

	/** Makes the stored fonts usable. Safe to call often. */
	load(): Promise<void> {
		this.loading ??= this.loadStored().catch((error) => {
			console.error("Failed to load your fonts:", error);
			this.loading = null;
		});
		return this.loading;
	}

	/** Names of the families, in alphabetical order. The same array until they change. */
	getFamilies(): string[] {
		return this.families;
	}

	has(family: string): boolean {
		return this.families.includes(family);
	}

	/** The files behind these families. */
	getFonts({ families }: { families: string[] }): CustomFont[] {
		return [...this.fonts.values()].flatMap(({ font }) =>
			families.includes(font.family) ? [font] : [],
		);
	}

	async import({
		files,
		keepExisting = false,
	}: {
		files: ReadonlyArray<{ name: string; data: Blob }>;
		/** Leaves out fonts that are already here, instead of replacing them. */
		keepExisting?: boolean;
	}): Promise<FontImportResult> {
		await this.load();
		const families = new Set<string>();
		const failed: FontImportResult["failed"] = [];
		for (const { name: fileName, data: blob } of files) {
			try {
				const data = await blob.arrayBuffer();
				const facts = await readFontFace({ data, fileName });
				const font: CustomFont = {
					...facts,
					// Bringing in the same font again replaces it.
					id: [facts.family, facts.weight, facts.style].join("|"),
					fileName,
					data,
					addedAt: Date.now(),
				};
				if (keepExisting && this.fonts.has(font.id)) continue;
				const face = await openFace(font);
				await this.storage.set({ key: font.id, value: font });
				this.use({ font, face });
				families.add(font.family);
			} catch (error) {
				failed.push({
					fileName,
					reason: error instanceof Error ? error.message : "Unknown error",
				});
			}
		}
		if (families.size > 0) this.update();
		return { families: [...families], failed };
	}

	async remove({ family }: { family: string }): Promise<void> {
		for (const { font, face } of [...this.fonts.values()]) {
			if (font.family !== family) continue;
			await this.storage.remove(font.id);
			document.fonts.delete(face);
			this.fonts.delete(font.id);
		}
		this.update();
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private async loadStored(): Promise<void> {
		const stored = await this.storage.getAll();
		await Promise.all(
			stored.map(async (font) => {
				try {
					this.use({ font, face: await openFace(font) });
				} catch (error) {
					console.error(`Failed to load the font ${font.fileName}:`, error);
				}
			}),
		);
		if (this.fonts.size > 0) this.update();
	}

	private use({ font, face }: { font: CustomFont; face: FontFace }): void {
		const previous = this.fonts.get(font.id);
		if (previous) document.fonts.delete(previous.face);
		document.fonts.add(face);
		this.fonts.set(font.id, { font, face });
	}

	private update(): void {
		this.families = [
			...new Set([...this.fonts.values()].map(({ font }) => font.family)),
		].sort((a, b) => a.localeCompare(b));
		for (const listener of this.listeners) listener();
	}
}

async function openFace({
	family,
	weight,
	style,
	data,
}: CustomFont): Promise<FontFace> {
	try {
		return await new FontFace(family, data, { weight, style }).load();
	} catch {
		throw new Error("The browser can't read this font");
	}
}

export const customFonts = new CustomFonts();
