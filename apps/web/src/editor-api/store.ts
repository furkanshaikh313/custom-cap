import { create } from "zustand";
import { persist } from "zustand/middleware";

export type LinkStatus =
	| "off"
	| "connecting"
	| "connected"
	/** Another tab is the one connected now. */
	| "replaced";

export interface Activity {
	id: string;
	/** Names of the commands. */
	commands: string[];
	status: "running" | "done" | "failed";
	error?: string;
}

const KEPT_ACTIVITIES = 30;

interface EditorApiState {
	/** The user's choice. Kept in this browser. */
	isOn: boolean;
	status: LinkStatus;
	/** Newest first. */
	activities: Activity[];
	setIsOn: (isOn: boolean) => void;
	setStatus: (status: LinkStatus) => void;
	setActivity: (activity: Activity) => void;
}

export const useEditorApiStore = create<EditorApiState>()(
	persist(
		(set) => ({
			isOn: false,
			status: "off",
			activities: [],
			setIsOn: (isOn) => set({ isOn }),
			setStatus: (status) => set({ status }),
			setActivity: (activity) =>
				set(({ activities }) => ({
					activities: activities.some(({ id }) => id === activity.id)
						? activities.map((item) => (item.id === activity.id ? activity : item))
						: [activity, ...activities].slice(0, KEPT_ACTIVITIES),
				})),
		}),
		{ name: "editor-api", partialize: ({ isOn }) => ({ isOn }) },
	),
);
