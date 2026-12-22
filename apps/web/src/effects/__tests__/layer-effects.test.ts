import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { blurEffectDefinition } from "@/effects/definitions/blur";
import {
	moveEffectDefinitions,
	smoothNoise,
} from "@/effects/definitions/move";
import { streakEffectDefinitions } from "@/effects/definitions/streak";
import { styliseEffectDefinitions } from "@/effects/definitions/stylise";
import {
	distortEffectDefinitions,
	repeatEffectDefinitions,
} from "@/effects/definitions/warp";
import { applyEffectMotion, canvasSpace, layerSpace } from "@/effects/scene";
import { integrateSpeed } from "@/effects/timing";
import type { EffectDefinition, EffectScene } from "@/effects/types";
import type { ParamValues } from "@/params";

const all = [
	...moveEffectDefinitions,
	...repeatEffectDefinitions,
	...distortEffectDefinitions,
	...streakEffectDefinitions,
	...styliseEffectDefinitions,
];
const canvas = { width: 1920, height: 1080 };
const scene: EffectScene = { space: canvasSpace(canvas), time: 0.7, phase: 0.7 };
const defaults = (definition: EffectDefinition): ParamValues =>
	Object.fromEntries(definition.params.map((param) => [param.key, param.default]));
const passesFor = (definition: EffectDefinition, overrides: ParamValues = {}) =>
	definition.renderer.buildPasses?.({
		effectParams: { ...defaults(definition), ...overrides },
		...canvas,
		scene,
	}) ?? [];
const find = (type: string) => {
	const definition = all.find((entry) => entry.type === type);
	if (!definition) throw new Error(`No effect ${type}`);
	return definition;
};

describe("effect definitions", () => {
	test("types and names are unique", () => {
		expect(all.length).toBe(27);
		expect(new Set(all.map((entry) => entry.type)).size).toBe(all.length);
		expect(new Set(all.map((entry) => entry.name)).size).toBe(all.length);
	});

	test("every pass uses a shader and settings the GPU engine knows", () => {
		const root = join(import.meta.dir, "../../../../../rust/crates/effects/src");
		const pipeline = readFileSync(join(root, "pipeline.rs"), "utf8");
		expect(readdirSync(join(root, "shaders"))).toContain("warp.wgsl");
		for (const definition of all) {
			const passes = passesFor(definition);
			expect(passes.length).toBeGreaterThan(0);
			for (const pass of passes) {
				if (pass.shader !== "gaussian-blur") {
					expect(pipeline).toContain(`id: "${pass.shader}"`);
				}
				for (const [name, value] of Object.entries(pass.uniforms)) {
					expect(pipeline).toContain(`"${name}"`);
					for (const number of [value].flat()) {
						expect(Number.isFinite(number)).toBe(true);
					}
				}
			}
		}
	});

	test("both ends of every slider give usable numbers", () => {
		for (const definition of all) {
			for (const param of definition.params) {
				if (param.type !== "number") continue;
				for (const value of [param.min, param.max ?? 100]) {
					for (const pass of passesFor(definition, { [param.key]: value })) {
						for (const number of Object.values(pass.uniforms).flat()) {
							expect(Number.isFinite(number)).toBe(true);
						}
					}
				}
			}
		}
	});

	test("blur at 0 has no passes", () => {
		expect(passesFor(blurEffectDefinition, { intensity: 0 })).toEqual([]);
	});
});

describe("move effects", () => {
	const motion = (type: string, phase: number, overrides: ParamValues = {}) => {
		const definition = find(type);
		const result = definition.motion?.({
			effectParams: { ...defaults(definition), ...overrides },
			scene: { ...scene, phase },
		});
		if (!result) throw new Error(`${type} does not move`);
		return result;
	};

	test("spin counts turns and swing returns to the middle", () => {
		expect(motion("spin", 1.5).rotate).toBe(540);
		expect(motion("swing", 0.25).rotate).toBeCloseTo(15);
		expect(motion("swing", 0.5).rotate).toBeCloseTo(0);
	});

	test("pulse starts and ends at normal size", () => {
		for (const shape of ["smooth", "beat"]) {
			expect(motion("pulse", 0, { shape }).scale).toBeCloseTo(1);
			expect(motion("pulse", 3, { shape }).scale).toBeCloseTo(1);
		}
		expect(motion("pulse", 0.5).scale).toBeCloseTo(1.15);
	});

	test("shake stays inside its limits and repeats exactly", () => {
		for (let phase = 0; phase < 5; phase += 0.013) {
			const { x, y, rotate } = motion("shake", phase);
			expect(Math.abs(x)).toBeLessThanOrEqual(40);
			expect(Math.abs(y)).toBeLessThanOrEqual(40);
			expect(Math.abs(rotate)).toBeLessThanOrEqual(2);
		}
		expect(motion("shake", 1.23)).toEqual(motion("shake", 1.23));
	});

	test("noise has no jumps", () => {
		for (let time = 0; time < 10; time += 0.01) {
			const change =
				smoothNoise({ time: time + 0.001, seed: 1 }) - smoothNoise({ time, seed: 1 });
			expect(Math.abs(change)).toBeLessThan(0.01);
		}
	});

	test("a swinging layer's top edge stays put", () => {
		const transform = { position: { x: 100, y: 50 }, rotate: 30, scaleX: 0.5, scaleY: 0.5 };
		const top = (at: typeof transform) => {
			const angle = (at.rotate * Math.PI) / 180;
			return [
				at.position.x + Math.sin(angle) * 200 * at.scaleY,
				at.position.y - Math.cos(angle) * 200 * at.scaleY,
			];
		};
		const swung = applyEffectMotion({
			transform,
			height: 400,
			motion: { x: 0, y: 0, rotate: 40, scale: 1.5, pivotY: -0.5 },
		});
		expect(swung.rotate).toBe(70);
		expect(top(swung)[0]).toBeCloseTo(top(transform)[0]);
		expect(top(swung)[1]).toBeCloseTo(top(transform)[1]);
	});
});

describe("layer space", () => {
	const place = (scale: number, rotate = 0) =>
		layerSpace({
			canvas,
			size: canvas,
			transform: { position: { x: 0, y: 0 }, rotate, scaleX: scale, scaleY: scale },
		});

	test("only a layer covering the frame mirrors at the edges", () => {
		expect(place(1).fillsCanvas).toBe(true);
		expect(place(1.2, 180).fillsCanvas).toBe(true);
		expect(place(0.9).fillsCanvas).toBe(false);
		expect(place(1, 10).fillsCanvas).toBe(false);
	});

	test("off-centre content turns with the layer", () => {
		const { center } = layerSpace({
			canvas,
			size: { width: 10, height: 10 },
			offset: { x: 100, y: 0 },
			transform: { position: { x: 0, y: 0 }, rotate: 90, scaleX: 2, scaleY: 2 },
		});
		expect(center.x).toBeCloseTo(960);
		expect(center.y).toBeCloseTo(740);
	});
});

describe("keyframed speed", () => {
	test("adds up a ramp exactly", () => {
		const total = integrateSpeed({ channel: {}, speedAt: (at) => 2 * at, seconds: 3.017 });
		expect(total).toBeCloseTo(3.017 ** 2, 6);
	});

	test("gives the same answer in any order", () => {
		const speedAt = (at: number) => 1 + Math.sin(at);
		const channel = {};
		const late = integrateSpeed({ channel, speedAt, seconds: 4 });
		const early = integrateSpeed({ channel, speedAt, seconds: 1 });
		expect(early).toBeCloseTo(integrateSpeed({ channel: {}, speedAt, seconds: 1 }), 10);
		expect(late).toBeCloseTo(4 + 1 - Math.cos(4), 4);
	});

	test("never runs backwards when the speed drops to 0", () => {
		const channel = {};
		const speedAt = (at: number) => Math.max(0, 1 - at);
		let previous = 0;
		for (let seconds = 0; seconds < 3; seconds += 0.01) {
			const total = integrateSpeed({ channel, speedAt, seconds });
			expect(total).toBeGreaterThanOrEqual(previous - 1e-9);
			previous = total;
		}
	});
});
