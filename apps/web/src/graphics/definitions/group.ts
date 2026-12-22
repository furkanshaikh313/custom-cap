import type { GraphicDefinition } from "../types";

export const GROUP_GRAPHIC_ID = "group";

/** The group's `matte` setting: what its top layer does to the layers below it. */
export type GroupMatte = "none" | "inside" | "outside";

export function readGroupMatte(value: unknown): GroupMatte {
	return value === "inside" || value === "outside" ? value : "none";
}

/**
 * Several layers that behave as one. The picture comes from the layers inside,
 * so this only draws the group's icon.
 */
export const groupGraphicDefinition: GraphicDefinition = {
	id: GROUP_GRAPHIC_ID,
	name: "Group",
	keywords: ["group", "nest", "compound", "precomp", "mask"],
	isInternal: true,
	params: [
		{
			key: "matte",
			label: "Top layer",
			type: "select",
			default: "none",
			keyframable: false,
			options: [
				{ value: "none", label: "Shown normally" },
				{ value: "inside", label: "Mask: show inside it" },
				{ value: "outside", label: "Mask: cut it out" },
			],
		},
	],
	render({ ctx, width, height }) {
		ctx.clearRect(0, 0, width, height);
		ctx.strokeStyle = "#ffffff";
		ctx.lineWidth = Math.max(1, width / 12);
		ctx.strokeRect(width * 0.1, height * 0.1, width * 0.55, height * 0.55);
		ctx.strokeRect(width * 0.35, height * 0.35, width * 0.55, height * 0.55);
	},
};
