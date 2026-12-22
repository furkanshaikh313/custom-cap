/**
 * Decoded frames are drawn into a few canvases that are used over and over.
 * The same canvas can hold a new picture, so anything that keeps a copy has to
 * compare this too.
 */
const versions = new WeakMap<object, number>();
let latest = 0;

export function markCanvasChanged(canvas: object): void {
	versions.set(canvas, ++latest);
}

/** Zero for pictures that never change. */
export function getCanvasVersion(source: object): number {
	return versions.get(source) ?? 0;
}
