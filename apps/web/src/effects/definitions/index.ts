import { effectsRegistry } from "../registry";
import { adjustEffectDefinition } from "./adjust";
import { blurEffectDefinition } from "./blur";
import { chromaKeyEffectDefinition } from "./chroma-key";
import { filterEffectDefinitions } from "./filters";
import { distortEffectDefinitions, repeatEffectDefinitions } from "./warp";
import { moveEffectDefinitions } from "./move";
import { streakEffectDefinitions } from "./streak";
import { styleEffectDefinitions } from "./style";
import { styliseEffectDefinitions } from "./stylise";
import { colorToolEffectDefinitions } from "./color-tools";

const defaultEffects = [
	...styleEffectDefinitions,
	...moveEffectDefinitions,
	...repeatEffectDefinitions,
	...distortEffectDefinitions,
	blurEffectDefinition,
	...streakEffectDefinitions,
	...styliseEffectDefinitions,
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
