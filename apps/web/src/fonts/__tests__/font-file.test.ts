import { describe, expect, test } from "bun:test";
import { deflateSync } from "node:zlib";
import { faceFromFileName, readFontFace } from "../font-file";

const u16 = (value: number) => [(value >> 8) & 255, value & 255];
const u32 = (value: number) => [...u16(value >>> 16), ...u16(value & 0xffff)];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
const utf16 = (text: string) => [...text].flatMap((c) => u16(c.charCodeAt(0)));

function nameTable(records: { platform: number; language: number; text: string }[]) {
	const texts = records.map(({ platform, text }) =>
		platform === 1 ? ascii(text) : utf16(text),
	);
	let offset = 0;
	return [
		...u16(0),
		...u16(records.length),
		...u16(6 + records.length * 12),
		...records.flatMap(({ platform, language }, i) => {
			const at = offset;
			offset += texts[i].length;
			return [platform, 1, language, 1, texts[i].length, at].flatMap(u16);
		}),
		...texts.flat(),
	];
}

const os2Table = (flags: number) => [
	...new Array(62).fill(0),
	...u16(flags),
	...new Array(16).fill(0),
];

const fvarTable = [
	...u32(0x00010000), ...u16(16), ...u16(2), ...u16(1), ...u16(20),
	...u16(0), ...u16(0),
	...ascii("wght"), ...u32(100 << 16), ...u32(400 << 16), ...u32(900 << 16),
	...u16(0), ...u16(256),
];

function plainFont(tables: Record<string, number[]>) {
	const names = Object.keys(tables);
	let offset = 12 + names.length * 16;
	const directory = names.flatMap((name) => {
		const at = offset;
		offset += tables[name].length;
		return [...ascii(name), ...u32(0), ...u32(at), ...u32(tables[name].length)];
	});
	return new Uint8Array([
		...u32(0x00010000), ...u16(names.length), 0, 0, 0, 0, 0, 0,
		...directory, ...Object.values(tables).flat(),
	]).buffer;
}

function woffFont(tables: Record<string, number[]>) {
	const names = Object.keys(tables);
	const packed = names.map((name) => {
		const small = [...deflateSync(new Uint8Array(tables[name]))];
		return small.length < tables[name].length ? small : tables[name];
	});
	let offset = 44 + names.length * 20;
	const directory = names.flatMap((name, i) => {
		const at = offset;
		offset += packed[i].length;
		return [
			...ascii(name), ...u32(at), ...u32(packed[i].length),
			...u32(tables[name].length), ...u32(0),
		];
	});
	return new Uint8Array([
		...ascii("wOFF"), ...new Array(8).fill(0), ...u16(names.length),
		...new Array(30).fill(0), ...directory, ...packed.flat(),
	]).buffer;
}

const names = nameTable([
	{ platform: 1, language: 0, text: "Mac Name" },
	{ platform: 3, language: 0x0407, text: "Deutscher Name" },
	{ platform: 3, language: 0x0409, text: "Grün Sans" },
]);

describe("readFontFace", () => {
	test("reads the name and style from plain and packed fonts", async () => {
		const tables = { name: names, "OS/2": os2Table(0b100001) };
		for (const data of [plainFont(tables), woffFont(tables)]) {
			expect(await readFontFace({ data, fileName: "x.ttf" })).toEqual({
				family: "Grün Sans",
				weight: "700",
				style: "italic",
			});
		}
	});

	test("gives variable fonts their range of weights", async () => {
		const data = plainFont({
			name: names,
			"OS/2": os2Table(64),
			fvar: fvarTable,
		});
		const { weight, style } = await readFontFace({ data, fileName: "x.ttf" });
		expect({ weight, style }).toEqual({ weight: "100 900", style: "normal" });
	});

	test("goes by the file name when the tables are broken or packed away", async () => {
		const broken = plainFont({ name: [0, 0, 0, 9, 0, 200], "OS/2": [1] });
		const packed = new Uint8Array([...ascii("wOF2"), ...new Array(40).fill(0)]);
		for (const data of [broken, packed.buffer]) {
			const face = await readFontFace({ data, fileName: "Open_Sans-Bold.woff2" });
			expect(face.family).toBe("Open Sans");
			expect(face.weight).toBe("700");
		}
	});

	test("turns away other files", async () => {
		const data = new TextEncoder().encode("just some words here").buffer;
		await expect(
			readFontFace({ data: data as ArrayBuffer, fileName: "a.ttf" }),
		).rejects.toThrow("not a font");
	});
});

test("faceFromFileName takes the style off the end only", () => {
	expect(faceFromFileName("Lato-BoldItalic.ttf")).toEqual({
		family: "Lato",
		weight: "700",
		style: "italic",
	});
	expect(faceFromFileName("Bold Stories.otf").family).toBe("Bold Stories");
	expect(faceFromFileName("Regular.ttf").family).toBe("Regular");
});
