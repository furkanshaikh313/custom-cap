import type { ParamValues } from "@/params";

/**
 * Styled text presets (the "text styles" row in the Text panel). Our own
 * designs, made only from the editor's text params: font, colour, outline,
 * shadow and background box. Fonts are Google Fonts from the font atlas.
 */
export interface TextStylePreset {
	id: string;
	name: string;
	group: "Basic" | "Bold" | "Outline" | "Label" | "Script" | "Retro";
	/** Placeholder content used for the preview and when added. */
	sample: string;
	params: ParamValues;
}

const bold = { fontWeight: "bold" } as const;

export const TEXT_STYLE_PRESETS: TextStylePreset[] = [
	// Basic
	{ id: "clean", name: "Clean", group: "Basic", sample: "Clean title", params: { fontFamily: "Montserrat", ...bold, color: "#ffffff", "shadow.enabled": true, "shadow.color": "#00000080", "shadow.blur": 14, "shadow.offsetX": 0, "shadow.offsetY": 4 } },
	{ id: "minimal", name: "Minimal", group: "Basic", sample: "minimal", params: { fontFamily: "Poppins", color: "#ffffff", letterSpacing: 6 } },
	{ id: "serif", name: "Editorial", group: "Basic", sample: "Editorial", params: { fontFamily: "Playfair Display", fontStyle: "italic", color: "#fff7e8", "shadow.enabled": true, "shadow.color": "#00000066", "shadow.blur": 18, "shadow.offsetX": 0, "shadow.offsetY": 3 } },
	{ id: "mono", name: "Typewriter", group: "Basic", sample: "typewriter", params: { fontFamily: "Space Mono", color: "#f2f2f2" } },

	// Bold
	{ id: "impact-yellow", name: "Headline", group: "Bold", sample: "HEADLINE", params: { fontFamily: "Anton", color: "#ffe14d", "stroke.enabled": true, "stroke.color": "#000000", "stroke.width": 14 } },
	{ id: "poster", name: "Poster", group: "Bold", sample: "POSTER", params: { fontFamily: "Bebas Neue", color: "#ffffff", letterSpacing: 4, "shadow.enabled": true, "shadow.color": "#000000", "shadow.blur": 0, "shadow.offsetX": 6, "shadow.offsetY": 6 } },
	{ id: "hype", name: "Hype", group: "Bold", sample: "LET'S GO", params: { fontFamily: "Anton", color: "#ffffff", "stroke.enabled": true, "stroke.color": "#ff2d75", "stroke.width": 16, "shadow.enabled": true, "shadow.color": "#000000aa", "shadow.blur": 16, "shadow.offsetX": 0, "shadow.offsetY": 6 } },
	{ id: "condensed", name: "Condensed", group: "Bold", sample: "CONDENSED", params: { fontFamily: "Oswald", ...bold, color: "#ffffff", letterSpacing: 2 } },

	// Outline
	{ id: "outline-white", name: "Outline", group: "Outline", sample: "Outline", params: { fontFamily: "Montserrat", ...bold, color: "#ffffff", "stroke.enabled": true, "stroke.color": "#111111", "stroke.width": 12 } },
	{ id: "outline-black", name: "Ink", group: "Outline", sample: "Ink", params: { fontFamily: "Montserrat", ...bold, color: "#111111", "stroke.enabled": true, "stroke.color": "#ffffff", "stroke.width": 12 } },
	{ id: "neon-pink", name: "Neon pink", group: "Outline", sample: "neon", params: { fontFamily: "Poppins", ...bold, color: "#ffe6f4", "stroke.enabled": true, "stroke.color": "#ff3fb0", "stroke.width": 6, "shadow.enabled": true, "shadow.color": "#ff3fb0", "shadow.blur": 40, "shadow.offsetX": 0, "shadow.offsetY": 0 } },
	{ id: "neon-cyan", name: "Neon blue", group: "Outline", sample: "neon", params: { fontFamily: "Poppins", ...bold, color: "#e6fbff", "stroke.enabled": true, "stroke.color": "#22d3ee", "stroke.width": 6, "shadow.enabled": true, "shadow.color": "#22d3ee", "shadow.blur": 40, "shadow.offsetX": 0, "shadow.offsetY": 0 } },
	{ id: "caption", name: "Caption", group: "Outline", sample: "Caption text", params: { fontFamily: "Poppins", ...bold, color: "#ffffff", "stroke.enabled": true, "stroke.color": "#000000", "stroke.width": 18 } },

	// Label (background box)
	{ id: "label-black", name: "Label", group: "Label", sample: "Label", params: { fontFamily: "Montserrat", ...bold, color: "#ffffff", "background.enabled": true, "background.color": "#000000cc", "background.cornerRadius": 20 } },
	{ id: "label-white", name: "Sticker label", group: "Label", sample: "Label", params: { fontFamily: "Montserrat", ...bold, color: "#111111", "background.enabled": true, "background.color": "#ffffff", "background.cornerRadius": 40 } },
	{ id: "label-yellow", name: "Highlight", group: "Label", sample: "Highlight", params: { fontFamily: "Poppins", ...bold, color: "#111111", "background.enabled": true, "background.color": "#ffd600", "background.cornerRadius": 10 } },
	{ id: "label-pill", name: "Pill", group: "Label", sample: "pill", params: { fontFamily: "Poppins", ...bold, color: "#ffffff", "background.enabled": true, "background.color": "#6d5dfc", "background.cornerRadius": 100 } },
	{ id: "label-red", name: "Breaking", group: "Label", sample: "BREAKING", params: { fontFamily: "Oswald", ...bold, color: "#ffffff", letterSpacing: 3, "background.enabled": true, "background.color": "#e11d2e", "background.cornerRadius": 0 } },

	// Script
	{ id: "script-white", name: "Script", group: "Script", sample: "Hello", params: { fontFamily: "Pacifico", color: "#ffffff", "shadow.enabled": true, "shadow.color": "#00000080", "shadow.blur": 12, "shadow.offsetX": 0, "shadow.offsetY": 4 } },
	{ id: "script-gold", name: "Gold script", group: "Script", sample: "Celebrate", params: { fontFamily: "Dancing Script", ...bold, color: "#f8d56b", "shadow.enabled": true, "shadow.color": "#7a4b00", "shadow.blur": 4, "shadow.offsetX": 2, "shadow.offsetY": 3 } },
	{ id: "handwritten", name: "Handwritten", group: "Script", sample: "my day", params: { fontFamily: "Caveat", ...bold, color: "#ffffff" } },
	{ id: "marker", name: "Marker", group: "Script", sample: "WOW", params: { fontFamily: "Permanent Marker", color: "#ffffff", "stroke.enabled": true, "stroke.color": "#000000", "stroke.width": 8 } },

	// Retro
	{ id: "retro-pop", name: "Retro pop", group: "Retro", sample: "Retro", params: { fontFamily: "Lobster", color: "#ffd23f", "stroke.enabled": true, "stroke.color": "#e4572e", "stroke.width": 10, "shadow.enabled": true, "shadow.color": "#29335c", "shadow.blur": 0, "shadow.offsetX": 8, "shadow.offsetY": 8 } },
	{ id: "vhs", name: "VHS", group: "Retro", sample: "PLAY ▶", params: { fontFamily: "Space Mono", ...bold, color: "#ffffff", "shadow.enabled": true, "shadow.color": "#ff004d", "shadow.blur": 0, "shadow.offsetX": 5, "shadow.offsetY": 0 } },
	{ id: "sunset", name: "Sunset", group: "Retro", sample: "SUNSET", params: { fontFamily: "Bebas Neue", color: "#ff9a3c", letterSpacing: 6, "shadow.enabled": true, "shadow.color": "#7b1fa2", "shadow.blur": 0, "shadow.offsetX": 5, "shadow.offsetY": 5 } },
];

export function getTextStylePreset(id: string): TextStylePreset | undefined {
	return TEXT_STYLE_PRESETS.find((preset) => preset.id === id);
}
