import { describe, expect, test } from "bun:test";
import type { ElementAnimations } from "@/animation/types";
import { applyLayerStyle, readLayerStyle } from "../style";

const channel = (id: string) => ({ keys: [{ id }] }) as never;
const border = { id: "e1", type: "border", params: { width: 5 }, enabled: true };
const shape = {
	type: "graphic",
	params: { fill: "#ff0000", strokeWidth: 4, sides: 6, opacity: 0.5, "transform.scaleX": 2 },
	animations: {
		"transform.rotate": channel("turn"),
		"params.lineEnd": channel("draw"),
		"params.sides": channel("shape"),
		"effects.e1.params.width": channel("grow"),
	} as ElementAnimations,
	effects: [{ ...border, carry: { time: 1, phases: {} } as never }],
};

describe("copying a style", () => {
	test("takes the look and leaves shape, place and split state behind", () => {
		const style = readLayerStyle(shape);
		expect(style.params).toEqual({ fill: "#ff0000", strokeWidth: 4, opacity: 0.5 });
		expect(Object.keys(style.animations)).toEqual(["params.lineEnd", "effects.e1.params.width"]);
		expect(style.effects).toEqual([border]);
	});

	test("text keeps its words and gets only settings it has", () => {
		const text = { type: "text", params: { content: "Hi", color: "#ffffff", opacity: 1 } };
		const result = applyLayerStyle({ layer: text, style: readLayerStyle(shape) });
		expect(result.params).toEqual({ content: "Hi", color: "#ffffff", opacity: 0.5 });
		expect(result.animations).toEqual({
			"effects.e1.params.width": shape.animations["effects.e1.params.width"],
		});
		expect(result.effects).toEqual([border]);
	});

	test("old keyframes of a pasted setting are removed, others stay", () => {
		const target = {
			type: "graphic",
			params: { fill: "#000000", points: 5 },
			animations: {
				"params.fill": channel("old"),
				"transform.positionX": channel("move"),
				"effects.gone.params.x": channel("old"),
			} as ElementAnimations,
		};
		const result = applyLayerStyle({ layer: target, style: readLayerStyle(shape) });
		expect(result.params).toMatchObject({ fill: "#ff0000", points: 5 });
		expect(Object.keys(result.animations).sort()).toEqual([
			"effects.e1.params.width",
			"params.lineEnd",
			"transform.positionX",
		]);
	});
});
