const files = new Map<string, Promise<Blob>>();

/** A library track's file. Downloaded once, however often it is played. */
export function getLibraryFile(url: string): Promise<Blob> {
	const known = files.get(url);
	if (known) return known;
	const loading = download(url);
	files.set(url, loading);
	loading.catch(() => files.delete(url));
	return loading;
}

async function download(url: string): Promise<Blob> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`Download failed (${response.status})`);
	return response.blob();
}
