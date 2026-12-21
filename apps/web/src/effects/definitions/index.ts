import { effectsRegistry } from "../registry";
import { adjustEffectDefinition } from "./adjust";
import { blurEffectDefinition } from "./blur";
import { chromaKeyEffectDefinition } from "./chroma-key";
import { filterEffectDefinitions } from "./filters";
import { colorToolEffectDefinitions } from "./color-tools";

const defaultEffects = [
	blurEffectDefinition,
	chromaKeyEffectDefinition,
	adjustEffectDefinition,
	...colorToolEffectDefinitions,
	...filterEffectDefinitions,
];

export function registerDefaultEffects(): void {
	for (const definition of defaultEffects) {
		if (effectsRegistry.has(definition.type)) {
			continue;
		}
		effectsRegistry.register({
			key: definition.type,
			definition,
		});
	}
}
