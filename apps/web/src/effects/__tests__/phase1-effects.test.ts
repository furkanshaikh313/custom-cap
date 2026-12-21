import { describe, expect, test } from "bun:test";
import {
	applyColorMatrix,
	composeColorOps,
	IDENTITY_MATRIX,
} from "@/effects/filters/color-matrix";
import { FILTER_PRESETS } from "@/effects/filters/presets";
import { filterEffectDefinitions } from "@/effects/definitions/filters";
import { chromaKeyEffectDefinition } from "@/effects/definitions/chroma-key";
import { adjustEffectDefinition } from "@/effects/definitions/adjust";
import type { EffectDefinition } from "@/effects/types";

const close = (a: number[], b: number[]) =>
	a.forEach((value, i) => expect(value).toBeCloseTo(b[i], 5));

describe("colour matrices", () => {
	test("empty recipe is identity", () => {
		expect(composeColorOps([])).toEqual(IDENTITY_MATRIX);
	});

	test("saturation 0 produces grey", () => {
		const [r, g, b] = applyColorMatrix(composeColorOps([{ op: "saturation", amount: 0 }]), [1, 0, 0]);
		close([r, g], [b, b]);
	});

	test("ops apply in order", () => {
		const matrix = composeColorOps([
			{ op: "brightness", amount: 0.1 },
			{ op: "contrast", amount: 2 },
		]);
		// (0.5 + 0.1) * 2 - 0.5 = 0.7
		close(applyColorMatrix(matrix, [0.5, 0.5, 0.5]), [0.7, 0.7, 0.7]);
	});

	test("every preset keeps mid-grey in a sane range", () => {
		for (const preset of FILTER_PRESETS) {
			const out = applyColorMatrix(composeColorOps(preset.ops), [0.5, 0.5, 0.5]);
			for (const channel of out) {
				expect(channel).toBeGreaterThan(0.2);
				expect(channel).toBeLessThan(0.8);
			}
		}
	});

	test("preset ids are unique", () => {
		const ids = FILTER_PRESETS.map((preset) => preset.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe("effect definitions", () => {
	const passesFor = (definition: EffectDefinition, overrides = {}) => {
		const effectParams = {
			...Object.fromEntries(definition.params.map((param) => [param.key, param.default])),
			...overrides,
		};
		return definition.renderer.passes.map((pass) => ({
			shader: pass.shader,
			uniforms: pass.uniforms({ effectParams, width: 1920, height: 1080 }),
		}));
	};

	test("chroma key converts colour and percentages", () => {
		const [pass] = passesFor(chromaKeyEffectDefinition, { keyColor: "#0000ff", intensity: 50 });
		expect(pass.shader).toBe("chroma-key");
		expect(pass.uniforms.u_key_color).toEqual([0, 0, 1]);
		expect(pass.uniforms.u_intensity).toBeCloseTo(0.5);
		expect(Object.keys(pass.uniforms).sort()).toEqual(
			["u_cleanup", "u_edge_feather", "u_intensity", "u_key_color", "u_shadow", "u_spill"],
		);
	});

	test("adjust maps every slider to a unit uniform", () => {
		const [pass] = passesFor(adjustEffectDefinition, { contrast: -50, grain: 100 });
		expect(pass.shader).toBe("color-adjust");
		expect(Object.keys(pass.uniforms)).toHaveLength(17);
		expect(pass.uniforms.u_contrast).toBeCloseTo(-0.5);
		expect(pass.uniforms.u_grain).toBeCloseTo(1);
		expect(pass.uniforms.u_brightness).toBe(0);
	});

	test("filters send a 3x4 matrix and strength", () => {
		expect(filterEffectDefinitions).toHaveLength(FILTER_PRESETS.length);
		const [pass] = passesFor(filterEffectDefinitions[0], { strength: 40 });
		expect(pass.shader).toBe("color-matrix");
		expect(pass.uniforms.u_row_r).toHaveLength(4);
		expect(pass.uniforms.u_strength).toBeCloseTo(0.4);
	});
});
