import type { ElementAnimations } from "@/animation/types";
import {
	buildEffectParamPath,
	resolveEffectParamsAtTime,
} from "@/animation/effect-param-channel";
import { resolveAnimationPathValueAtTime } from "@/animation/resolve";
import type { ParamValues } from "@/params";
import type { TimelineElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import { integrateSpeed, type EffectCarry } from "./timing";
import type { Effect } from "./types";

/** An effect's settings and how far it has run at a moment of its clip. */
export function readEffectAt({
	effect,
	animations,
	localTime,
}: {
	effect: Pick<Effect, "id" | "params" | "carry">;
	animations: ElementAnimations | undefined;
	localTime: number;
}): { params: ParamValues; time: number; phase: number } {
	const params = resolveEffectParamsAtTime({
		effectId: effect.id,
		params: effect.params,
		animations,
		localTime,
	});
	const seconds = localTime / TICKS_PER_SECOND;
	const { speed } = effect.params;
	const speedPath = buildEffectParamPath({
		effectId: effect.id,
		paramKey: "speed",
	});
	const speedChannel = animations?.[speedPath];

	let phase = seconds;
	if (typeof speed === "number") {
		phase = speedChannel
			? integrateSpeed({
					channel: speedChannel,
					seconds,
					speedAt: (at) =>
						resolveAnimationPathValueAtTime({
							animations,
							propertyPath: speedPath,
							localTime: at * TICKS_PER_SECOND,
							fallbackValue: speed,
						}),
				})
			: speed * seconds;
	}
	return {
		params,
		time: seconds + (effect.carry?.seconds ?? 0),
		phase: phase + (effect.carry?.phase ?? 0),
	};
}

/** What the second half of a split clip needs so its effects carry on without a jump. */
export function carryEffects({
	element,
	splitTime,
}: {
	element: TimelineElement;
	splitTime: number;
}): { effects?: Effect[]; carry?: EffectCarry } {
	const carryAt = (effect: Pick<Effect, "id" | "params" | "carry">) => {
		const { time, phase } = readEffectAt({
			effect,
			animations: element.animations,
			localTime: splitTime,
		});
		return { seconds: time, phase };
	};
	if (element.type === "effect") {
		return { carry: carryAt(element) };
	}
	if (!("effects" in element) || !element.effects?.length) return {};
	return {
		effects: element.effects.map((effect) => ({
			...effect,
			carry: carryAt(effect),
		})),
	};
}
