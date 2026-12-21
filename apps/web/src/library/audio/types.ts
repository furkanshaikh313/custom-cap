export type LibraryAudioKind = "music" | "sfx";

/** One track from the music / sound effects library (see /api/library/audio). */
export interface LibraryAudioItem {
	id: string;
	title: string;
	creator: string;
	durationSeconds: number | null;
	url: string;
	license: string;
	licenseUrl: string | null;
	landingUrl: string | null;
	source: string;
	attribution: string;
	tags: string[];
	kind?: LibraryAudioKind;
}

export interface LibraryCategory {
	id: string;
	label: string;
	query: string;
}

/** Categories in the spirit of CapCut's Music and Sound effects lists. */
export const MUSIC_CATEGORIES: LibraryCategory[] = [
	{ id: "vlog", label: "Vlog", query: "vlog upbeat" },
	{ id: "travel", label: "Travel", query: "travel adventure" },
	{ id: "chill", label: "Chill", query: "chill" },
	{ id: "happy", label: "Happy", query: "happy" },
	{ id: "lofi", label: "Lo-fi", query: "lofi" },
	{ id: "cinematic", label: "Cinematic", query: "cinematic epic" },
	{ id: "electronic", label: "Electronic", query: "electronic dance" },
	{ id: "hiphop", label: "Hip hop", query: "hip hop beat" },
	{ id: "rock", label: "Rock", query: "rock" },
	{ id: "piano", label: "Piano", query: "piano" },
	{ id: "romantic", label: "Romantic", query: "romantic love" },
	{ id: "sad", label: "Sad", query: "sad emotional" },
];

export const SFX_CATEGORIES: LibraryCategory[] = [
	{ id: "transition", label: "Transitions", query: "whoosh" },
	{ id: "funny", label: "Funny", query: "cartoon boing" },
	{ id: "applause", label: "Applause", query: "applause" },
	{ id: "laugh", label: "Laugh", query: "laugh" },
	{ id: "notification", label: "Notification", query: "notification ding" },
	{ id: "click", label: "Click", query: "click" },
	{ id: "camera", label: "Camera", query: "camera shutter" },
	{ id: "magic", label: "Magic", query: "magic sparkle" },
	{ id: "impact", label: "Impact", query: "impact hit" },
	{ id: "pop", label: "Pop", query: "pop bubble" },
	{ id: "nature", label: "Nature", query: "birds nature ambience" },
	{ id: "typing", label: "Typing", query: "typing keyboard" },
];
