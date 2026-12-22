import { getPersistedKeybindingsState } from "../persisted-state";

/** Adds the copy and paste style shortcuts, unless the user already uses those keys. */
export function v7ToV8({ state }: { state: unknown }): unknown {
	const v7 = getPersistedKeybindingsState({ state });
	if (!v7) return state;
	return {
		...v7,
		keybindings: {
			"ctrl+alt+c": "copy-style",
			"ctrl+alt+v": "paste-style",
			...v7.keybindings,
		},
	};
}
