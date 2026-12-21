/** Fade in / out lengths in seconds, scaled down so they never overlap. */
export function resolveFades(
	params: Record<string, unknown>,
	durationSeconds: number,
): { fadeIn: number; fadeOut: number } {
	const read = (value: unknown) =>
		typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
	let fadeIn = read(params.fadeIn);
	let fadeOut = read(params.fadeOut);
	if (fadeIn + fadeOut > durationSeconds && fadeIn + fadeOut > 0) {
		const scale = Math.max(0, durationSeconds) / (fadeIn + fadeOut);
		fadeIn *= scale;
		fadeOut *= scale;
	}
	return { fadeIn, fadeOut };
}

/** Linear fade gain (0..1) at a time in seconds from the clip's start. */
export function fadeGainAt(
	params: Record<string, unknown>,
	durationSeconds: number,
	localTime: number,
): number {
	const { fadeIn, fadeOut } = resolveFades(params, durationSeconds);
	if (fadeIn === 0 && fadeOut === 0) return 1;
	let gain = 1;
	if (fadeIn > 0 && localTime < fadeIn) gain *= Math.max(0, localTime / fadeIn);
	const remaining = durationSeconds - localTime;
	if (fadeOut > 0 && remaining < fadeOut) gain *= Math.max(0, remaining / fadeOut);
	return gain;
}
