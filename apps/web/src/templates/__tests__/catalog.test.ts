import { describe, expect, test } from "bun:test";
import { TEMPLATES, TEMPLATE_CATEGORIES } from "../catalog";
import { planTemplate, coverScale, TEMPLATE_TICKS_PER_SECOND } from "../build";
import { templateDuration } from "../types";
import { TEXT_STYLE_PRESETS } from "@/text/presets";
import { FILTER_PRESETS } from "@/effects/filters/presets";

// Transition ids from transitions/definitions.ts (that module pulls in wasm-backed helpers).
const TRANSITION_IDS = new Set([
	"dissolve", "blur", "additive-dissolve", "non-additive-dissolve", "luma-fade", "dither-dissolve",
	"push-left", "push-right", "push-up", "push-down", "slide-left", "slide-right", "slide-up", "slide-down",
	"split", "whip-left", "whip-right", "wipe-left", "wipe-right", "wipe-up", "wipe-down", "wipe-diagonal",
	"iris", "barn-door-vertical", "zoom-in", "zoom-out", "spin", "glitch", "flash",
]);

/** MediaTime is a branded number; compare as plain numbers. */
const num = (value: number): number => value;

let n = 0;
const nextId = () => `k${n++}`;

describe("template catalog", () => {
	test("ids are unique and categories known", () => {
		const ids = TEMPLATES.map((t) => t.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const t of TEMPLATES) expect(TEMPLATE_CATEGORIES).toContain(t.category);
		for (const c of TEMPLATE_CATEGORIES) expect(TEMPLATES.some((t) => t.category === c)).toBe(true);
	});

	test("every filter, transition and text style exists", () => {
		const filters = new Set(FILTER_PRESETS.map((f) => f.id));
		const styles = new Set(TEXT_STYLE_PRESETS.map((s) => s.id));
		for (const t of TEMPLATES) {
			for (const slot of t.slots) {
				if (slot.filter) expect(filters.has(slot.filter)).toBe(true);
				if (slot.transitionIn) expect(TRANSITION_IDS.has(slot.transitionIn.type)).toBe(true);
			}
			for (const text of t.texts) expect(styles.has(text.style)).toBe(true);
		}
	});

	test("text fits inside the template and transitions fit inside slots", () => {
		for (const t of TEMPLATES) {
			const media = t.slots.reduce((s, x) => s + x.duration, 0);
			expect(templateDuration(t)).toBeCloseTo(media, 5);
			for (const slot of t.slots) {
				if (slot.transitionIn) expect(slot.transitionIn.duration).toBeLessThanOrEqual(slot.duration);
			}
		}
	});

	test("beat templates cut on a 120 BPM grid", () => {
		for (const t of TEMPLATES.filter((x) => x.category === "Beat")) {
			for (const slot of t.slots) expect((slot.duration / 0.5) % 1).toBe(0);
		}
	});
});

describe("planTemplate", () => {
	const template = TEMPLATES.find((t) => t.id === "wanderlust")!;
	const canvas = { width: 1920, height: 1080 };

	test("lays slots end to end with transitions between them", () => {
		const media = template.slots.map((_, i) => ({ mediaId: `m${i}`, mediaType: "image" as const, name: `p${i}`, width: 1920, height: 1080 }));
		const plan = planTemplate({ template, media, canvas, startSeconds: 2, nextId });
		expect(plan.visuals).toHaveLength(template.slots.length);
		expect(num(plan.visuals[0].startTime)).toBe(2 * TEMPLATE_TICKS_PER_SECOND);
		expect(plan.visuals[0].transitionIn).toBeUndefined();
		for (let i = 1; i < plan.visuals.length; i++) {
			const prev = plan.visuals[i - 1];
			expect(num(plan.visuals[i].startTime)).toBe(prev.startTime + prev.duration);
			expect(plan.visuals[i].transitionIn?.type).toBe("dissolve");
		}
		expect(plan.visuals[0].filter).toBe("teal-orange");
		expect(num(plan.texts[0].startTime)).toBe((2 + 0.5) * TEMPLATE_TICKS_PER_SECOND);
	});

	test("short videos keep the grid and are flagged", () => {
		const media = template.slots.map((_, i) => ({ mediaId: `m${i}`, mediaType: "video" as const, name: `v${i}`, durationSeconds: i === 1 ? 1 : 10 }));
		const plan = planTemplate({ template, media, canvas, nextId });
		expect(plan.visuals[1].short).toBe(true);
		expect(num(plan.visuals[1].duration)).toBe(1 * TEMPLATE_TICKS_PER_SECOND);
		expect(num(plan.visuals[2].startTime)).toBe((3 + 2.5) * TEMPLATE_TICKS_PER_SECOND);
		// After a short clip there is a gap, so no transition into the next one.
		expect(plan.visuals[2].transitionIn).toBeUndefined();
		expect(num(plan.visuals[0].trimEnd)).toBe((10 - 3) * TEMPLATE_TICKS_PER_SECOND);
	});

	test("cover scale fills the frame", () => {
		expect(coverScale({ mediaWidth: 1080, mediaHeight: 1920, canvasWidth: 1920, canvasHeight: 1080 })).toBeCloseTo((1920 / 1080) / (1080 / 1920), 5);
		expect(coverScale({ mediaWidth: 1920, mediaHeight: 1080, canvasWidth: 1920, canvasHeight: 1080 })).toBe(1);
	});

	test("motion keyframes stay inside the clip and text keyframes are ordered", () => {
		for (const t of TEMPLATES) {
			const media = t.slots.map((_, i) => ({ mediaId: `m${i}`, mediaType: "image" as const, name: "x", width: 1000, height: 1000 }));
			const plan = planTemplate({ template: t, media, canvas, nextId });
			for (const item of [...plan.visuals, ...plan.texts]) {
				for (const channel of Object.values(item.animations ?? {})) {
					const keys = (channel as { keys: Array<{ time: number }> }).keys;
					for (let i = 0; i < keys.length; i++) {
						expect(keys[i].time).toBeGreaterThanOrEqual(0);
						expect(keys[i].time).toBeLessThanOrEqual(item.duration);
						if (i > 0) expect(keys[i].time).toBeGreaterThan(keys[i - 1].time);
					}
				}
			}
		}
	});

	test("text overrides and style presets apply", () => {
		const plan = planTemplate({ template, media: [], textOverrides: ["PATAGONIA"], canvas, nextId });
		expect(plan.visuals).toHaveLength(0);
		expect(plan.texts[0].params.content).toBe("PATAGONIA");
		expect(plan.texts[0].params.fontFamily).toBe("Bebas Neue");
		expect(plan.texts[1].params["transform.positionY"]).toBe(Math.round(0.7 * 540));
	});
});
