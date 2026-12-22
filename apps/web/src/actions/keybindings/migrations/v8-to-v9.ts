import { getPersistedKeybindingsState } from "../persisted-state";

/** Adds the group shortcuts, unless the user already uses those keys. */
export function v8ToV9({ state }: { state: unknown }): unknown {
	const v8 = getPersistedKeybindingsState({ state });
	if (!v8) return state;
	return {
		...v8,
		keybindings: {
			"ctrl+g": "group-selected",
			"ctrl+shift+g": "ungroup-selected",
			...v8.keybindings,
		},
	};
}
