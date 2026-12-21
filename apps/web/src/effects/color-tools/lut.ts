/**
 * 3D LUTs: parse Adobe/Resolve-style .cube files and resample them to the
 * 17^3 grid the `lut` shader uses. Tables are stored in effect params as a
 * compact comma-separated string (RGB triples, red fastest).
 */

export const LUT_SIZE = 17;
export const LUT_TABLE_LENGTH = LUT_SIZE * LUT_SIZE * LUT_SIZE * 3;

export interface ParsedCube {
	title: string | null;
	size: number;
	domainMin: [number, number, number];
	domainMax: [number, number, number];
	/** size^3 RGB triples, red fastest. */
	data: Float32Array;
}

export function parseCubeFile(text: string): ParsedCube {
	let size = 0;
	let title: string | null = null;
	let domainMin: [number, number, number] = [0, 0, 0];
	let domainMax: [number, number, number] = [1, 1, 1];
	const values: number[] = [];
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const upper = line.toUpperCase();
		if (upper.startsWith("TITLE")) {
			title = line.replace(/^TITLE\s*/i, "").replace(/^"|"$/g, "") || null;
		} else if (upper.startsWith("LUT_3D_SIZE")) {
			size = Number.parseInt(line.split(/\s+/)[1] ?? "", 10);
		} else if (upper.startsWith("LUT_1D_SIZE")) {
			throw new Error("1D LUTs are not supported; use a 3D .cube file.");
		} else if (upper.startsWith("DOMAIN_MIN")) {
			domainMin = parseTriple(line);
		} else if (upper.startsWith("DOMAIN_MAX")) {
			domainMax = parseTriple(line);
		} else if (/^[-+.\d]/.test(line)) {
			const triple = line.split(/\s+/).map(Number);
			if (triple.length >= 3 && triple.slice(0, 3).every(Number.isFinite)) {
				values.push(triple[0], triple[1], triple[2]);
			}
		}
	}
	if (!Number.isFinite(size) || size < 2 || size > 256) {
		throw new Error("Missing or invalid LUT_3D_SIZE.");
	}
	if (values.length !== size * size * size * 3) {
		throw new Error(`Expected ${size ** 3} entries, found ${values.length / 3}.`);
	}
	return { title, size, domainMin, domainMax, data: Float32Array.from(values) };
}

function parseTriple(line: string): [number, number, number] {
	const [, r, g, b] = line.split(/\s+/).map(Number);
	return [r ?? 0, g ?? 0, b ?? 0];
}

/** Trilinear lookup into a parsed cube at an input colour in [0, 1]. */
function lookup(cube: ParsedCube, r: number, g: number, b: number): [number, number, number] {
	const n = cube.size;
	const coord = (value: number, axis: 0 | 1 | 2) => {
		const span = cube.domainMax[axis] - cube.domainMin[axis] || 1;
		const t = (value - cube.domainMin[axis]) / span;
		return Math.max(0, Math.min(1, t)) * (n - 1);
	};
	const pr = coord(r, 0);
	const pg = coord(g, 1);
	const pb = coord(b, 2);
	const r0 = Math.min(Math.floor(pr), n - 2);
	const g0 = Math.min(Math.floor(pg), n - 2);
	const b0 = Math.min(Math.floor(pb), n - 2);
	const fr = pr - r0;
	const fg = pg - g0;
	const fb = pb - b0;
	const at = (ri: number, gi: number, bi: number, c: number) =>
		cube.data[((bi * n + gi) * n + ri) * 3 + c];
	const out: [number, number, number] = [0, 0, 0];
	for (let c = 0; c < 3; c++) {
		const x00 = at(r0, g0, b0, c) * (1 - fr) + at(r0 + 1, g0, b0, c) * fr;
		const x10 = at(r0, g0 + 1, b0, c) * (1 - fr) + at(r0 + 1, g0 + 1, b0, c) * fr;
		const x01 = at(r0, g0, b0 + 1, c) * (1 - fr) + at(r0 + 1, g0, b0 + 1, c) * fr;
		const x11 = at(r0, g0 + 1, b0 + 1, c) * (1 - fr) + at(r0 + 1, g0 + 1, b0 + 1, c) * fr;
		const y0 = x00 * (1 - fg) + x10 * fg;
		const y1 = x01 * (1 - fg) + x11 * fg;
		out[c] = y0 * (1 - fb) + y1 * fb;
	}
	return out;
}

/** Resamples any cube to the 17^3 grid used by the shader. */
export function resampleCube(cube: ParsedCube): number[] {
	const table: number[] = [];
	const n = LUT_SIZE - 1;
	for (let b = 0; b <= n; b++) {
		for (let g = 0; g <= n; g++) {
			for (let r = 0; r <= n; r++) {
				table.push(...lookup(cube, r / n, g / n, b / n));
			}
		}
	}
	return table;
}

export function identityLutTable(): number[] {
	const table: number[] = [];
	const n = LUT_SIZE - 1;
	for (let b = 0; b <= n; b++) {
		for (let g = 0; g <= n; g++) {
			for (let r = 0; r <= n; r++) table.push(r / n, g / n, b / n);
		}
	}
	return table;
}

export function encodeLutTable(table: number[]): string {
	return table.map((value) => Math.round(Math.max(0, Math.min(1, value)) * 10000) / 10000).join(",");
}

const decodeCache = new Map<string, number[]>();
let identity: number[] | null = null;

/** Decodes a stored table (cached: this runs on every rendered frame). Identity when empty/invalid. */
export function decodeLutTable(encoded: unknown): number[] {
	const key = typeof encoded === "string" ? encoded : "";
	if (!key) return (identity ??= identityLutTable());
	const cached = decodeCache.get(key);
	if (cached) return cached;
	const values = key.split(",").map(Number);
	const table =
		values.length === LUT_TABLE_LENGTH && values.every(Number.isFinite)
			? values
			: (identity ??= identityLutTable());
	if (decodeCache.size > 8) decodeCache.delete(decodeCache.keys().next().value as string);
	decodeCache.set(key, table);
	return table;
}
