import { useEffect, useSyncExternalStore } from "react";
import { customFonts } from "./custom-fonts";

const subscribe = (listener: () => void) => customFonts.subscribe(listener);
const getFamilies = () => customFonts.getFamilies();
const NONE: string[] = [];

/** Names of the user's own font families. */
export function useCustomFonts(): string[] {
	useEffect(() => {
		void customFonts.load();
	}, []);
	return useSyncExternalStore(subscribe, getFamilies, () => NONE);
}
