/** Reads the few facts the editor needs out of a font file. */

export interface FontFacts {
	family: string;
	/** As CSS writes it: "400", "700", or a range for variable fonts. */
	weight: string;
	style: "normal" | "italic";
}

export const FONT_FILE_EXTENSIONS = [".ttf", ".otf", ".woff", ".woff2"] as const;

const FAMILY_NAME = 1;
const WINDOWS = 3;
const MACINTOSH = 1;
const ENGLISH_US = 0x0409;
const ITALIC_FLAG = 1 << 0;
const BOLD_FLAG = 1 << 5;

const tag = (view: DataView, at: number) =>
	String.fromCharCode(
		view.getUint8(at),
		view.getUint8(at + 1),
		view.getUint8(at + 2),
		view.getUint8(at + 3),
	);

/**
 * Fonts are named the way they group into regular, bold and italic, because
 * those are the switches a text layer has. "Montserrat Light" is a family of
 * its own then, rather than a weight of Montserrat nobody could pick.
 */
export async function readFontFace({
	data,
	fileName,
}: {
	data: ArrayBuffer;
	fileName: string;
}): Promise<FontFacts> {
	const fallback = faceFromFileName(fileName);
	const view = new DataView(data);
	if (view.byteLength < 12) throw new Error("This is not a font file");
	const kind = tag(view, 0);
	if (kind === "ttcf") {
		throw new Error("Font collections (.ttc) aren't supported");
	}
	// Its insides are packed in a way only the browser can open.
	if (kind === "wOF2") return fallback;
	const isPlain =
		kind === "OTTO" || kind === "true" || view.getUint32(0) === 0x00010000;
	if (!isPlain && kind !== "wOFF") throw new Error("This is not a font file");

	try {
		const read = kind === "wOFF" ? readWoffTable : readPlainTable;
		const [name, os2, fvar] = await Promise.all(
			["name", "OS/2", "fvar"].map((wanted) => read({ view, wanted })),
		);
		const flags = os2 && os2.byteLength >= 64 ? os2.getUint16(62) : null;
		return {
			family: (name && readFamily(name)) || fallback.family,
			weight:
				(fvar && readWeightRange(fvar)) ||
				(flags === null ? fallback.weight : flags & BOLD_FLAG ? "700" : "400"),
			style:
				flags === null
					? fallback.style
					: flags & ITALIC_FLAG
						? "italic"
						: "normal",
		};
	} catch {
		// A sloppy table doesn't mean the browser can't use the font.
		return fallback;
	}
}

/** "Open_Sans-BoldItalic.woff2" is Open Sans, bold and italic. */
export function faceFromFileName(fileName: string): FontFacts {
	const base = fileName.replace(/\.[^.]+$/, "");
	const style = /italic|oblique/i.test(base) ? "italic" : "normal";
	const weight = /bold/i.test(base) ? "700" : "400";
	const family = base
		.replace(/([-_ ]*(bold|italic|oblique|regular))+$/i, "")
		.replace(/[-_]+/g, " ")
		.trim();
	return { family: family || base || "My font", weight, style };
}

type ReadTable = (params: {
	view: DataView;
	wanted: string;
}) => Promise<DataView | null>;

const readPlainTable: ReadTable = async ({ view, wanted }) => {
	const count = view.getUint16(4);
	for (let i = 0; i < count; i++) {
		const at = 12 + i * 16;
		if (tag(view, at) !== wanted) continue;
		return new DataView(
			view.buffer,
			view.getUint32(at + 8),
			view.getUint32(at + 12),
		);
	}
	return null;
};

const readWoffTable: ReadTable = async ({ view, wanted }) => {
	const count = view.getUint16(12);
	for (let i = 0; i < count; i++) {
		const at = 44 + i * 20;
		if (tag(view, at) !== wanted) continue;
		const offset = view.getUint32(at + 4);
		const packedSize = view.getUint32(at + 8);
		const size = view.getUint32(at + 12);
		if (packedSize === size) return new DataView(view.buffer, offset, size);
		const unpacked = await new Response(
			new Blob([new Uint8Array(view.buffer as ArrayBuffer, offset, packedSize)])
				.stream()
				.pipeThrough(new DecompressionStream("deflate")),
		).arrayBuffer();
		return new DataView(unpacked);
	}
	return null;
};

function readFamily(view: DataView): string | null {
	const count = view.getUint16(2);
	const storage = view.getUint16(4);
	let best: { text: string; rank: number } | null = null;
	for (let i = 0; i < count; i++) {
		const at = 6 + i * 12;
		if (view.getUint16(at + 6) !== FAMILY_NAME) continue;
		const platform = view.getUint16(at);
		const language = view.getUint16(at + 4);
		const size = view.getUint16(at + 8);
		const start = view.byteOffset + storage + view.getUint16(at + 10);
		const isMac = platform === MACINTOSH;
		const text = new TextDecoder(isMac ? "macintosh" : "utf-16be")
			.decode(new Uint8Array(view.buffer as ArrayBuffer, start, size))
			.replace(/\0/g, "")
			.trim();
		const rank =
			platform === WINDOWS && language === ENGLISH_US
				? 3
				: isMac && language === 0
					? 2
					: 1;
		if (text && (!best || rank > best.rank)) best = { text, rank };
	}
	return best?.text ?? null;
}

function readWeightRange(view: DataView): string | null {
	const axes = view.getUint16(4);
	const count = view.getUint16(8);
	const size = view.getUint16(10);
	for (let i = 0; i < count; i++) {
		const at = axes + i * size;
		if (tag(view, at) !== "wght") continue;
		const lowest = Math.max(1, Math.round(view.getInt32(at + 4) / 65536));
		const highest = Math.min(1000, Math.round(view.getInt32(at + 12) / 65536));
		return `${lowest} ${highest}`;
	}
	return null;
}
