const MAX_CODES = 4096;
const TABLE_SIZE = 16384;
const TABLE_MASK = TABLE_SIZE - 1;
const MAX_BLOCK = 255;

/**
 * The compressed picture part of a GIF frame: the starting code size, the
 * data in blocks of up to 255 bytes, and an empty block at the end.
 */
export function compressIndices({
	indices,
	bitsPerPixel,
}: {
	indices: Uint8Array;
	bitsPerPixel: number;
}): Uint8Array {
	const minCodeSize = Math.max(2, bitsPerPixel);
	const clearCode = 1 << minCodeSize;
	const endCode = clearCode + 1;

	let out = new Uint8Array(Math.max(256, indices.length >> 1));
	let length = 0;
	const push = (byte: number) => {
		if (length === out.length) {
			const bigger = new Uint8Array(out.length * 2);
			bigger.set(out);
			out = bigger;
		}
		out[length++] = byte;
	};

	push(minCodeSize);
	let blockStart = length;
	push(0);
	const closeBlock = () => {
		out[blockStart] = length - blockStart - 1;
	};

	let bits = 0;
	let bitCount = 0;
	const pushDataByte = (byte: number) => {
		if (length - blockStart - 1 === MAX_BLOCK) {
			closeBlock();
			blockStart = length;
			push(0);
		}
		push(byte);
	};

	let codeSize = minCodeSize + 1;
	const pushCode = (code: number) => {
		bits |= code << bitCount;
		bitCount += codeSize;
		while (bitCount >= 8) {
			pushDataByte(bits & 0xff);
			bits >>>= 8;
			bitCount -= 8;
		}
	};

	// Known runs, by (code of the run so far, next index).
	const keys = new Int32Array(TABLE_SIZE).fill(-1);
	const codes = new Int16Array(TABLE_SIZE);
	let nextCode = endCode + 1;

	pushCode(clearCode);
	if (indices.length > 0) {
		let run = indices[0];
		for (let i = 1; i < indices.length; i++) {
			const index = indices[i];
			const key = (run << 8) | index;
			let slot = Math.imul(key, 0x9e3779b1) >>> 18;
			while (keys[slot] !== -1 && keys[slot] !== key) {
				slot = (slot + 1) & TABLE_MASK;
			}
			if (keys[slot] === key) {
				run = codes[slot];
				continue;
			}
			pushCode(run);
			if (nextCode < MAX_CODES) {
				if (nextCode === 1 << codeSize) codeSize++;
				keys[slot] = key;
				codes[slot] = nextCode++;
			} else {
				pushCode(clearCode);
				keys.fill(-1);
				nextCode = endCode + 1;
				codeSize = minCodeSize + 1;
			}
			run = index;
		}
		pushCode(run);
		// The reader has added one more run by now, which can widen its codes.
		if (nextCode < MAX_CODES && nextCode === 1 << codeSize) codeSize++;
	}
	pushCode(endCode);
	if (bitCount > 0) pushDataByte(bits & 0xff);
	closeBlock();
	if (length - blockStart > 1) push(0);
	return out.slice(0, length);
}
