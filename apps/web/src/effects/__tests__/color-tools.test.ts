import { describe, expect, test } from "bun:test";
import {
	evaluateCurve,
	formatCurvePoints,
	parseCurvePoints,
	sampleCurve,
	CURVE_SAMPLES,
} from "@/effects/color-tools/curves";
import {
	LUT_SIZE,
	LUT_TABLE_LENGTH,
	decodeLutTable,
	encodeLutTable,
	identityLutTable,
	parseCubeFile,
	resampleCube,
} from "@/effects/color-tools/lut";
import { rgbToWheel, wheelToRgb } from "@/effects/color-tools/wheels";
import {
	colorWheelsEffectDefinition,
	curvesEffectDefinition,
	hslEffectDefinition,
	lutEffectDefinition,
} from "@/effects/definitions/color-tools";
import { chromaKeyEffectDefinition } from "@/effects/definitions/chroma-key";
import { adjustEffectDefinition } from "@/effects/definitions/adjust";
import type { EffectDefinition } from "@/effects/types";
import type { ParamValues } from "@/params";

const passesFor = (definition: EffectDefinition, params: ParamValues) =>
	definition.renderer.passes.map((pass) => ({
		shader: pass.shader,
		uniforms: pass.uniforms({ effectParams: params, width: 100, height: 100 }),
	}));

const defaultsOf = (definition: EffectDefinition) =>
	Object.fromEntries(definition.params.map((param) => [param.key, param.default]));

describe("curves", () => {
	test("identity curve samples a straight line", () => {
		const samples = sampleCurve("0,0;1,1");
		expect(samples).toHaveLength(CURVE_SAMPLES);
		samples.forEach((value, i) => expect(value).toBeCloseTo(i / (CURVE_SAMPLES - 1), 5));
	});

	test("passes through its points and stays monotone", () => {
		const points = parseCurvePoints("0,0;0.25,0.15;0.75,0.85;1,1");
		expect(evaluateCurve(points, 0.25)).toBeCloseTo(0.15, 5);
		expect(evaluateCurve(points, 0.75)).toBeCloseTo(0.85, 5);
		let previous = -1;
		for (let i = 0; i <= 100; i++) {
			const value = evaluateCurve(points, i / 100);
			expect(value).toBeGreaterThanOrEqual(previous - 1e-9);
			previous = value;
		}
	});

	test("falls back to identity on bad input and round-trips points", () => {
		expect(parseCurvePoints("junk")).toEqual([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
		expect(formatCurvePoints(parseCurvePoints("1,1;0,0.1;0.5,0.6"))).toBe("0,0.1;0.5,0.6;1,1");
	});
});

describe("LUTs", () => {
	const cube = (size: number, fn: (r: number, g: number, b: number) => number[]) => {
		const lines = [`TITLE "Test"`, `LUT_3D_SIZE ${size}`];
		for (let b = 0; b < size; b++)
			for (let g = 0; g < size; g++)
				for (let r = 0; r < size; r++)
					lines.push(fn(r / (size - 1), g / (size - 1), b / (size - 1)).join(" "));
		return lines.join("\n");
	};

	test("parses a .cube file and resamples it to 17^3", () => {
		const parsed = parseCubeFile(cube(2, (r, g, b) => [1 - r, 1 - g, 1 - b]));
		expect(parsed.title).toBe("Test");
		const table = resampleCube(parsed);
		expect(table).toHaveLength(LUT_TABLE_LENGTH);
		expect(table.slice(0, 3)).toEqual([1, 1, 1]);
		const mid = ((8 * LUT_SIZE + 8) * LUT_SIZE + 8) * 3;
		expect(table[mid]).toBeCloseTo(0.5, 5);
	});

	test("an identity cube resamples to the identity table", () => {
		const table = resampleCube(parseCubeFile(cube(5, (r, g, b) => [r, g, b])));
		identityLutTable().forEach((value, i) => expect(table[i]).toBeCloseTo(value, 5));
	});

	test("rejects broken files", () => {
		expect(() => parseCubeFile("LUT_3D_SIZE 2\n0 0 0")).toThrow();
		expect(() => parseCubeFile("LUT_1D_SIZE 4")).toThrow();
	});

	test("encodes compactly and decodes, with identity for empty", () => {
		const table = resampleCube(parseCubeFile(cube(2, (r, g, b) => [g, b, r])));
		const decoded = decodeLutTable(encodeLutTable(table));
		decoded.forEach((value, i) => expect(value).toBeCloseTo(table[i], 3));
		expect(decodeLutTable("")).toEqual(identityLutTable());
	});
});

describe("colour wheels", () => {
	test("wheel position round-trips through RGB", () => {
		for (const rgb of [
			[0.3, -0.1, 0.05],
			[0, 0, 0],
			[-0.2, 0.4, 0.1],
		] as Array<[number, number, number]>) {
			const back = wheelToRgb(rgbToWheel(rgb));
			back.forEach((value, i) => expect(value).toBeCloseTo(rgb[i], 5));
		}
	});

	test("pure red sits on the +x axis", () => {
		const state = rgbToWheel([0.4, -0.2, -0.2]);
		expect(state.y).toBeCloseTo(0, 5);
		expect(state.x).toBeGreaterThan(0);
		expect(state.luminance).toBeCloseTo(0, 5);
	});
});

describe("colour tool effects", () => {
	test("defaults are neutral and pack the right uniform sizes", () => {
		const [hsl] = passesFor(hslEffectDefinition, defaultsOf(hslEffectDefinition));
		expect(Object.keys(hsl.uniforms)).toHaveLength(8);
		expect(hsl.uniforms.u_red).toEqual([0, 0, 0]);

		const [curves] = passesFor(curvesEffectDefinition, defaultsOf(curvesEffectDefinition));
		expect((curves.uniforms.u_luma as number[]).length).toBe(15);

		const [wheels] = passesFor(colorWheelsEffectDefinition, defaultsOf(colorWheelsEffectDefinition));
		expect(wheels.uniforms.u_intensity).toBe(1);
		expect(wheels.uniforms.u_offset).toEqual([0, 0, 0]);

		const [lut] = passesFor(lutEffectDefinition, defaultsOf(lutEffectDefinition));
		expect((lut.uniforms.u_table as number[]).length).toBe(LUT_TABLE_LENGTH);
		expect(lut.uniforms.u_skin_protect).toBe(0);
	});

	test("Adjust has CapCut's Lightness and Effects sliders", () => {
		const keys = adjustEffectDefinition.params.map((param) => param.key);
		for (const key of ["whites", "blacks", "brilliance", "clarity"]) expect(keys).toContain(key);
		const [pass] = passesFor(adjustEffectDefinition, { whites: 50, clarity: -20 });
		expect(pass.uniforms.u_whites).toBe(0.5);
		expect(pass.uniforms.u_clarity).toBe(-0.2);
	});

	test("chroma key does nothing until a colour is picked", () => {
		const defaults = defaultsOf(chromaKeyEffectDefinition);
		expect(defaults.intensity).toBe(20);
		expect(defaults.edgeFeather).toBe(0);
		const [unpicked] = passesFor(chromaKeyEffectDefinition, defaults);
		expect(unpicked.uniforms.u_intensity).toBe(0);
		const [picked] = passesFor(chromaKeyEffectDefinition, { ...defaults, keyColor: "#00ff00", cleanup: 40 });
		expect(picked.uniforms.u_intensity).toBe(0.2);
		expect(picked.uniforms.u_cleanup).toBe(0.4);
	});
});
