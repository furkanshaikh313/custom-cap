/**
 * A small zip writer and reader. Files are stored without compression: what
 * goes in here (PNG, video, fonts) is already compressed.
 */

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_RECORD = 0x06054b50;
const LOCAL_HEADER_SIZE = 30;
const CENTRAL_HEADER_SIZE = 46;
const END_RECORD_SIZE = 22;
const MAX_COMMENT_SIZE = 0xffff;
const UTF8_NAMES = 0x0800;
const ENCRYPTED = 0x0001;
const STORED = 0;
const DEFLATED = 8;
const MAX_ENTRIES = 0xffff;
/** Beyond this a zip needs the zip64 extension, which this writer leaves out. */
const MAX_SIZE = 0xffffffff;

export interface ZipFile {
	name: string;
	data: Blob;
}

const CRC_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let bit = 0; bit < 8; bit++) {
			c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		}
		table[n] = c >>> 0;
	}
	return table;
})();

/** Feed chunks in order, passing the previous result as `previous`. */
export function crc32(bytes: Uint8Array, previous = 0): number {
	let crc = ~previous >>> 0;
	for (let i = 0; i < bytes.length; i++) {
		crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
	}
	return ~crc >>> 0;
}

async function crcOfBlob(blob: Blob): Promise<number> {
	const reader = blob.stream().getReader();
	let crc = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return crc;
		crc = crc32(value, crc);
	}
}

/** Date and time as zip stores them: local time, two-second steps, from 1980. */
export function toDosDateTime(date: Date): { date: number; time: number } {
	const year = Math.max(1980, Math.min(2107, date.getFullYear()));
	return {
		date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
		time:
			(date.getHours() << 11) |
			(date.getMinutes() << 5) |
			(date.getSeconds() >> 1),
	};
}

/**
 * Builds a zip one file at a time. The files' own bytes are referenced, not
 * copied, so a large video does not have to fit in memory twice.
 */
export class ZipWriter {
	private parts: BlobPart[] = [];
	private directory: BlobPart[] = [];
	private directorySize = 0;
	private offset = 0;
	private count = 0;
	private names = new Set<string>();
	private readonly modified: { date: number; time: number };

	constructor({ modified = new Date() }: { modified?: Date } = {}) {
		this.modified = toDosDateTime(modified);
	}

	async add({ name, data }: ZipFile): Promise<void> {
		if (this.names.has(name)) throw new Error(`"${name}" is in the zip twice`);
		const nameBytes = new TextEncoder().encode(name);
		const end = this.offset + LOCAL_HEADER_SIZE + nameBytes.length + data.size;
		if (this.count >= MAX_ENTRIES || end > MAX_SIZE) {
			throw new Error("This is too large for one file (the limit is 4 GB)");
		}
		const crc = await crcOfBlob(data);
		this.names.add(name);

		const local = new DataView(new ArrayBuffer(LOCAL_HEADER_SIZE));
		local.setUint32(0, LOCAL_HEADER, true);
		local.setUint16(4, 20, true);
		this.writeShared({ view: local, at: 6, crc, data, nameBytes });

		const central = new DataView(new ArrayBuffer(CENTRAL_HEADER_SIZE));
		central.setUint32(0, CENTRAL_HEADER, true);
		central.setUint16(4, 20, true);
		central.setUint16(6, 20, true);
		this.writeShared({ view: central, at: 8, crc, data, nameBytes });
		central.setUint32(42, this.offset, true);

		this.parts.push(local.buffer, nameBytes, data);
		this.directory.push(central.buffer, nameBytes);
		this.directorySize += CENTRAL_HEADER_SIZE + nameBytes.length;
		this.offset = end;
		this.count++;
	}

	finish({ type = "application/zip" }: { type?: string } = {}): Blob {
		if (this.offset + this.directorySize > MAX_SIZE) {
			throw new Error("This is too large for one file (the limit is 4 GB)");
		}
		const end = new DataView(new ArrayBuffer(END_RECORD_SIZE));
		end.setUint32(0, END_RECORD, true);
		end.setUint16(8, this.count, true);
		end.setUint16(10, this.count, true);
		end.setUint32(12, this.directorySize, true);
		end.setUint32(16, this.offset, true);
		return new Blob([...this.parts, ...this.directory, end.buffer], { type });
	}

	/** The run of fields that local and central headers have in common. */
	private writeShared({
		view,
		at,
		crc,
		data,
		nameBytes,
	}: {
		view: DataView;
		at: number;
		crc: number;
		data: Blob;
		nameBytes: Uint8Array;
	}): void {
		view.setUint16(at, UTF8_NAMES, true);
		view.setUint16(at + 2, STORED, true);
		view.setUint16(at + 4, this.modified.time, true);
		view.setUint16(at + 6, this.modified.date, true);
		view.setUint32(at + 8, crc, true);
		view.setUint32(at + 12, data.size, true);
		view.setUint32(at + 16, data.size, true);
		view.setUint16(at + 20, nameBytes.length, true);
	}
}

export interface ZipEntry {
	name: string;
	size: number;
	/** Reads the file out. Fails if its contents are damaged. */
	read(): Promise<Blob>;
}

const DAMAGED = "The file is damaged or incomplete";

async function readView(
	blob: Blob,
	start: number,
	size: number,
): Promise<DataView> {
	if (start < 0 || start + size > blob.size) throw new Error(DAMAGED);
	return new DataView(await blob.slice(start, start + size).arrayBuffer());
}

/** Lists what is in a zip. Also reads zips that were unpacked and packed again. */
export async function readZip(blob: Blob): Promise<Map<string, ZipEntry>> {
	const tailSize = Math.min(blob.size, END_RECORD_SIZE + MAX_COMMENT_SIZE);
	const tail = await readView(blob, blob.size - tailSize, tailSize);
	let endAt = -1;
	for (let at = tailSize - END_RECORD_SIZE; at >= 0; at--) {
		if (tail.getUint32(at, true) === END_RECORD) {
			endAt = at;
			break;
		}
	}
	if (endAt < 0) throw new Error("This is not a zip file");

	const count = tail.getUint16(endAt + 10, true);
	const directorySize = tail.getUint32(endAt + 12, true);
	const directoryStart = tail.getUint32(endAt + 16, true);
	const directory = await readView(blob, directoryStart, directorySize);
	const entries = new Map<string, ZipEntry>();

	let at = 0;
	for (let i = 0; i < count; i++) {
		if (
			at + CENTRAL_HEADER_SIZE > directorySize ||
			directory.getUint32(at, true) !== CENTRAL_HEADER
		) {
			throw new Error(DAMAGED);
		}
		const flags = directory.getUint16(at + 8, true);
		const method = directory.getUint16(at + 10, true);
		const crc = directory.getUint32(at + 16, true);
		const packedSize = directory.getUint32(at + 20, true);
		const size = directory.getUint32(at + 24, true);
		const nameSize = directory.getUint16(at + 28, true);
		const extraSize = directory.getUint16(at + 30, true);
		const commentSize = directory.getUint16(at + 32, true);
		const headerStart = directory.getUint32(at + 42, true);
		const nameStart = at + CENTRAL_HEADER_SIZE;
		if (nameStart + nameSize > directorySize) throw new Error(DAMAGED);
		const name = new TextDecoder().decode(
			new Uint8Array(directory.buffer, nameStart, nameSize),
		);
		entries.set(name, {
			name,
			size,
			read: () =>
				readEntry({ blob, flags, method, crc, packedSize, size, headerStart }),
		});
		at = nameStart + nameSize + extraSize + commentSize;
	}
	return entries;
}

async function readEntry({
	blob,
	flags,
	method,
	crc,
	packedSize,
	size,
	headerStart,
}: {
	blob: Blob;
	flags: number;
	method: number;
	crc: number;
	packedSize: number;
	size: number;
	headerStart: number;
}): Promise<Blob> {
	if (flags & ENCRYPTED) throw new Error("The file is password protected");
	const header = await readView(blob, headerStart, LOCAL_HEADER_SIZE);
	if (header.getUint32(0, true) !== LOCAL_HEADER) throw new Error(DAMAGED);
	// The two headers can have different extra fields, so use this one's sizes.
	const start =
		headerStart +
		LOCAL_HEADER_SIZE +
		header.getUint16(26, true) +
		header.getUint16(28, true);
	if (start + packedSize > blob.size) throw new Error(DAMAGED);
	const packed = blob.slice(start, start + packedSize);

	let data: Blob;
	if (method === STORED) {
		data = packed;
	} else if (method === DEFLATED) {
		data = await inflate({ packed, size });
	} else {
		throw new Error("The file uses a kind of compression that isn't supported");
	}
	if (data.size !== size || (await crcOfBlob(data)) !== crc) {
		throw new Error(DAMAGED);
	}
	return data;
}

/** Stops as soon as there is more than the zip said, so a tiny file can't fill the memory. */
async function inflate({
	packed,
	size,
}: {
	packed: Blob;
	size: number;
}): Promise<Blob> {
	const reader = packed
		.stream()
		.pipeThrough(new DecompressionStream("deflate-raw"))
		.getReader();
	const parts: BlobPart[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return new Blob(parts);
		total += value.length;
		if (total > size) {
			await reader.cancel();
			throw new Error(DAMAGED);
		}
		parts.push(value as BlobPart);
	}
}
