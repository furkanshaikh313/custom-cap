/** How far an effect had got when its clip was split, so the second half carries on. */
export interface EffectCarry {
	seconds: number;
	phase: number;
}

const STEPS_PER_SECOND = 30;
/** Running totals per animated speed. Keyed by the channel, which is replaced on every edit. */
const totalsByChannel = new WeakMap<object, number[]>();

/**
 * Speed added up over time. Multiplying time by the current speed would make an
 * effect jump whenever its speed is keyframed; adding it up keeps it smooth.
 */
export function integrateSpeed({
	channel,
	speedAt,
	seconds,
}: {
	channel: object;
	speedAt: (seconds: number) => number;
	seconds: number;
}): number {
	if (seconds <= 0) return 0;
	let totals = totalsByChannel.get(channel);
	if (!totals) {
		totals = [0];
		totalsByChannel.set(channel, totals);
	}
	const step = 1 / STEPS_PER_SECOND;
	const whole = Math.floor(seconds * STEPS_PER_SECOND);
	for (let index = totals.length; index <= whole; index++) {
		// Simpson's rule, which is exact for straight ramps and close for eases.
		const from = (index - 1) * step;
		const sum =
			speedAt(from) + 4 * speedAt(from + step / 2) + speedAt(from + step);
		totals.push(totals[index - 1] + (sum * step) / 6);
	}
	const start = whole * step;
	const rest = seconds - start;
	return totals[whole] + ((speedAt(start) + speedAt(seconds)) / 2) * rest;
}
