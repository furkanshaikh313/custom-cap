import { describe, expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";
import { crc32, readZip, toDosDateTime, ZipWriter } from "../zip";

const pack = async (files: Record<string, string>) => {
	const zip = new ZipWriter({ modified: new Date(2026, 11, 22, 13, 45, 31) });
	for (const [name, text] of Object.entries(files)) {
		await zip.add({ name, data: new Blob([text]) });
	}
	return zip.finish();
};

const text = async (zip: Blob, name: string) =>
	(await (await readZip(zip)).get(name)?.read())?.text();

describe("zip", () => {
	test("matches the standard checksum, also in pieces", () => {
		const bytes = new TextEncoder().encode("123456789");
		expect(crc32(bytes)).toBe(0xcbf43926);
		expect(crc32(bytes.slice(4), crc32(bytes.slice(0, 4)))).toBe(0xcbf43926);
	});

	test("gives back what was put in", async () => {
		const files = { "a.txt": "hello", "media/ü 字.txt": "", "b/c": "x".repeat(9999) };
		const zip = await pack(files);
		expect([...(await readZip(zip)).keys()]).toEqual(Object.keys(files));
		for (const [name, contents] of Object.entries(files)) {
			expect(await text(zip, name)).toBe(contents);
		}
	});

	test("is found behind a comment at the end", async () => {
		const zip = await pack({ a: "one" });
		expect(await text(new Blob([zip, "a comment"]), "a")).toBe("one");
	});

	test("notices damage, cut-off files and files that aren't zips", async () => {
		const bytes = new Uint8Array(await (await pack({ a: "hello" })).arrayBuffer());
		const changed = bytes.slice();
		changed[32] ^= 1;
		await expect(text(new Blob([changed]), "a")).rejects.toThrow("damaged");
		await expect(readZip(new Blob([bytes.slice(0, -30)]))).rejects.toThrow();
		await expect(readZip(new Blob(["not a zip"]))).rejects.toThrow("not a zip");
		await expect(readZip(new Blob([]))).rejects.toThrow();
	});

	test("reads compressed files, and stops at the size they claim", async () => {
		const original = new TextEncoder().encode("abc".repeat(5000));
		const packed = new Uint8Array(deflateRawSync(original));
		const build = (claimed: number) => {
			const local = new DataView(new ArrayBuffer(30));
			local.setUint32(0, 0x04034b50, true);
			local.setUint16(26, 1, true);
			const central = new DataView(new ArrayBuffer(46));
			central.setUint32(0, 0x02014b50, true);
			central.setUint16(10, 8, true);
			central.setUint32(16, crc32(original), true);
			central.setUint32(20, packed.length, true);
			central.setUint32(24, claimed, true);
			central.setUint16(28, 1, true);
			const end = new DataView(new ArrayBuffer(22));
			end.setUint32(0, 0x06054b50, true);
			end.setUint16(10, 1, true);
			end.setUint32(12, 47, true);
			end.setUint32(16, 31 + packed.length, true);
			return new Blob([
				local.buffer, "a", packed, central.buffer, "a", end.buffer,
			]);
		};
		expect(await text(build(original.length), "a")).toBe("abc".repeat(5000));
		await expect(text(build(10), "a")).rejects.toThrow("damaged");
	});

	test("refuses the same name twice", async () => {
		const zip = new ZipWriter();
		await zip.add({ name: "a", data: new Blob(["1"]) });
		await expect(zip.add({ name: "a", data: new Blob(["2"]) })).rejects.toThrow();
	});

	test("stores dates the way zip does", () => {
		expect(toDosDateTime(new Date(2026, 11, 22, 13, 45, 31))).toEqual({
			date: (46 << 9) | (12 << 5) | 22,
			time: (13 << 11) | (45 << 5) | 15,
		});
	});
});
