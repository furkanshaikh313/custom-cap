import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { editorApiLink } from "../link";
import { useEditorApiStore } from "../store";

/**
 * Connects while the user has the API on. Stays connected between pages, so a
 * request can go from one project to another.
 */
export function useEditorApiLink(): void {
	const router = useRouter();
	const isOn = useEditorApiStore((state) => state.isOn);

	useEffect(() => {
		editorApiLink.setNavigate((path) => router.push(path));
	}, [router]);

	useEffect(() => {
		if (isOn) editorApiLink.connect();
		else editorApiLink.disconnect();
	}, [isOn]);
}
