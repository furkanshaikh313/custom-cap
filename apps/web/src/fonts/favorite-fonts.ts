import { create } from "zustand";
import { persist } from "zustand/middleware";

interface FavoriteFontsStore {
	families: string[];
	toggle: (family: string) => void;
}

export const useFavoriteFonts = create<FavoriteFontsStore>()(
	persist(
		(set) => ({
			families: [],
			toggle: (family) =>
				set(({ families }) => ({
					families: families.includes(family)
						? families.filter((name) => name !== family)
						: [...families, family],
				})),
		}),
		{ name: "favorite-fonts" },
	),
);
