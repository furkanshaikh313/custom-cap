import { describe, expect, test } from "bun:test";
import { resolveReferences } from "../references";

const answers = [{ element: { id: "a" } }, { elements: [{ id: "b" }] }];

describe("resolveReferences", () => {
	test("fills in earlier answers at any depth", () => {
		expect(
			resolveReferences({
				value: {
					elements: [{ $ref: "0.element.id" }, "c"],
					settings: { parent: { $ref: "1.elements.0.id" } },
				},
				answers,
			}),
		).toEqual({ elements: ["a", "c"], settings: { parent: "b" } });
	});

	test("leaves everything else alone", () => {
		const value = { text: "$ref", n: null, both: { $ref: "0", other: 1 } };
		expect(resolveReferences({ value, answers })).toEqual(value);
	});

	test("refuses what isn't there, including inherited properties", () => {
		for (const $ref of ["2.element.id", "0.nope", "0.constructor", ""]) {
			expect(() => resolveReferences({ value: { $ref }, answers })).toThrow(
				"$ref",
			);
		}
	});
});
