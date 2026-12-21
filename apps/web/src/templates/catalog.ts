import type {
	TemplateDefinition,
	TemplateMediaSlot,
	SlotMotion,
} from "./types";

/**
 * Our own original templates. Each is a timing, look and text layout; the
 * media is always the user's. Filters, transitions and text styles refer to
 * ids defined elsewhere in the editor (checked in __tests__/catalog.test.ts).
 */

function cuts({
	durations,
	transition,
	transitionDuration = 0.5,
	filter,
	motions = ["zoom-in", "zoom-out"],
}: {
	durations: number[];
	transition?: string | string[];
	transitionDuration?: number;
	filter?: string;
	motions?: SlotMotion[];
}): TemplateMediaSlot[] {
	return durations.map((duration, index) => {
		const type = Array.isArray(transition)
			? transition[index % transition.length]
			: transition;
		return {
			duration,
			filter,
			motion: motions[index % motions.length],
			transitionIn:
				index > 0 && type ? { type, duration: transitionDuration } : undefined,
		};
	});
}

export const TEMPLATES: TemplateDefinition[] = [
	// Vlog
	{
		id: "day-in-my-life",
		name: "Day in my life",
		category: "Vlog",
		aspect: "9:16",
		description: "Six warm shots with soft zooms and a handwritten title.",
		palette: ["#f6d365", "#fda085"],
		musicQuery: "vlog upbeat",
		slots: cuts({ durations: [2, 1.5, 1.5, 1.5, 1.5, 2], transition: "dissolve", transitionDuration: 0.4, filter: "film-warm" }),
		texts: [
			{ start: 0.2, duration: 2.6, text: "a day in my life", style: "handwritten", y: -0.55, size: 11, motion: "rise" },
			{ start: 8.2, duration: 1.8, text: "see you tomorrow", style: "handwritten", y: 0.6, size: 8, motion: "fade" },
		],
	},
	{
		id: "weekend-recap",
		name: "Weekend recap",
		category: "Vlog",
		aspect: "16:9",
		description: "Quick cuts with whip pans and a bold label title.",
		palette: ["#43cea2", "#185a9d"],
		musicQuery: "happy",
		slots: cuts({ durations: [1.6, 1.2, 1.2, 1.2, 1.2, 1.6], transition: ["whip-left", "whip-right"], transitionDuration: 0.4, filter: "fresh", motions: ["zoom-in", "pan-left", "pan-right"] }),
		texts: [
			{ start: 0, duration: 2.2, text: "WEEKEND RECAP", style: "label-black", y: 0, size: 9, motion: "pop" },
		],
	},
	{
		id: "morning-routine",
		name: "Morning routine",
		category: "Vlog",
		aspect: "9:16",
		description: "Bright, airy look with numbered steps.",
		palette: ["#fdfbfb", "#a1c4fd"],
		musicQuery: "chill",
		slots: cuts({ durations: [2.2, 2.2, 2.2, 2.2], transition: "luma-fade", filter: "bright" }),
		texts: [
			{ start: 0, duration: 2.2, text: "1. coffee", style: "label-white", y: 0.55, size: 6, motion: "slide-left" },
			{ start: 2.2, duration: 2.2, text: "2. stretch", style: "label-white", y: 0.55, size: 6, motion: "slide-left" },
			{ start: 4.4, duration: 2.2, text: "3. journal", style: "label-white", y: 0.55, size: 6, motion: "slide-left" },
			{ start: 6.6, duration: 2.2, text: "4. go!", style: "label-white", y: 0.55, size: 6, motion: "slide-left" },
		],
	},

	// Travel
	{
		id: "wanderlust",
		name: "Wanderlust",
		category: "Travel",
		aspect: "16:9",
		description: "Cinematic teal-orange grade with slow pans.",
		palette: ["#0f2027", "#2c5364"],
		musicQuery: "cinematic",
		slots: cuts({ durations: [3, 2.5, 2.5, 2.5, 3], transition: "dissolve", transitionDuration: 0.8, filter: "teal-orange", motions: ["pan-right", "zoom-in", "pan-left", "zoom-out"] }),
		texts: [
			{ start: 0.5, duration: 3, text: "WANDERLUST", style: "poster", y: 0, size: 16, motion: "fade" },
			{ start: 11, duration: 2.5, text: "Iceland · 2026", style: "minimal", y: 0.7, size: 5, motion: "fade" },
		],
	},
	{
		id: "postcard-from",
		name: "Postcard from…",
		category: "Travel",
		aspect: "9:16",
		description: "Faded postcard look with a script place name.",
		palette: ["#ffecd2", "#fcb69f"],
		musicQuery: "travel",
		slots: cuts({ durations: [2.5, 2, 2, 2, 2.5], transition: ["slide-left", "slide-up"], transitionDuration: 0.5, filter: "postcard" }),
		texts: [
			{ start: 0.3, duration: 3, text: "greetings from", style: "minimal", y: -0.35, size: 5, motion: "fade" },
			{ start: 0.6, duration: 2.7, text: "Lisbon", style: "script-white", y: -0.15, size: 14, motion: "pop" },
		],
	},
	{
		id: "road-trip",
		name: "Road trip",
		category: "Travel",
		aspect: "16:9",
		description: "Super 8 grade, pushes between clips and a retro title.",
		palette: ["#f7971e", "#ffd200"],
		musicQuery: "rock",
		slots: cuts({ durations: [2, 2, 2, 2, 2, 2], transition: ["push-left", "push-right"], transitionDuration: 0.5, filter: "super-eight", motions: ["pan-left", "pan-right"] }),
		texts: [
			{ start: 0, duration: 2.5, text: "ROAD TRIP", style: "sunset", y: 0, size: 18, motion: "pop" },
		],
	},

	// Birthday
	{
		id: "happy-birthday",
		name: "Happy birthday",
		category: "Birthday",
		aspect: "9:16",
		description: "Gold script greeting, flash cuts and a warm look.",
		palette: ["#f093fb", "#f5576c"],
		musicQuery: "happy",
		slots: cuts({ durations: [2, 1.5, 1.5, 1.5, 2.5], transition: "flash", transitionDuration: 0.3, filter: "sweet", motions: ["pop", "zoom-in", "zoom-out"] }),
		texts: [
			{ start: 0.2, duration: 3, text: "Happy Birthday", style: "script-gold", y: -0.4, size: 12, motion: "pop" },
			{ start: 6.5, duration: 2.5, text: "make a wish ✨", style: "script-white", y: 0.5, size: 8, motion: "rise" },
		],
	},
	{
		id: "party-time",
		name: "Party time",
		category: "Birthday",
		aspect: "1:1",
		description: "Neon titles over punchy quick cuts.",
		palette: ["#8e2de2", "#4a00e0"],
		musicQuery: "electronic",
		slots: cuts({ durations: [1, 1, 1, 1, 1, 1, 1, 1], transition: ["glitch", "zoom-in"], transitionDuration: 0.25, filter: "cyber", motions: ["pop", "zoom-out"] }),
		texts: [
			{ start: 0, duration: 4, text: "PARTY", style: "neon-pink", y: -0.2, size: 20, motion: "pop" },
			{ start: 4, duration: 4, text: "TIME", style: "neon-cyan", y: 0.2, size: 20, motion: "pop" },
		],
	},

	// Love
	{
		id: "our-story",
		name: "Our story",
		category: "Love",
		aspect: "9:16",
		description: "Soft rosy grade, slow dissolves and an editorial title.",
		palette: ["#ff9a9e", "#fecfef"],
		musicQuery: "romantic",
		slots: cuts({ durations: [3, 2.5, 2.5, 2.5, 3], transition: "dissolve", transitionDuration: 1, filter: "rosy" }),
		texts: [
			{ start: 0.5, duration: 3.5, text: "our story", style: "serif", y: 0, size: 12, motion: "fade" },
			{ start: 10.5, duration: 3, text: "forever & always", style: "serif", y: 0.55, size: 6, motion: "fade" },
		],
	},
	{
		id: "anniversary",
		name: "Anniversary",
		category: "Love",
		aspect: "16:9",
		description: "Black-and-white memories with a gold script title.",
		palette: ["#232526", "#414345"],
		musicQuery: "piano",
		slots: cuts({ durations: [3, 3, 3, 3], transition: "iris", transitionDuration: 0.8, filter: "silver", motions: ["zoom-in", "pan-right", "zoom-out", "pan-left"] }),
		texts: [
			{ start: 0.5, duration: 3.5, text: "One year", style: "script-gold", y: 0, size: 16, motion: "fade" },
		],
	},

	// Beat
	{
		id: "beat-drop",
		name: "Beat drop",
		category: "Beat",
		aspect: "9:16",
		description: "Twelve half-second cuts timed for 120 BPM, with glitch hits.",
		palette: ["#000000", "#e11d48"],
		musicQuery: "electronic",
		slots: cuts({ durations: Array(12).fill(0.5), transition: ["glitch", "flash", "zoom-in"], transitionDuration: 0.15, filter: "drama", motions: ["pop", "zoom-out", "zoom-in"] }),
		texts: [
			{ start: 0, duration: 1.5, text: "3", style: "impact-yellow", y: 0, size: 30, motion: "pop" },
			{ start: 1.5, duration: 1.5, text: "2", style: "impact-yellow", y: 0, size: 30, motion: "pop" },
			{ start: 3, duration: 1.5, text: "1", style: "impact-yellow", y: 0, size: 30, motion: "pop" },
		],
	},
	{
		id: "flash-cuts",
		name: "Flash cuts",
		category: "Beat",
		aspect: "16:9",
		description: "Eight one-beat cuts at 120 BPM with white flashes.",
		palette: ["#ffffff", "#8e9eab"],
		musicQuery: "hip hop",
		slots: cuts({ durations: Array(8).fill(1), transition: "flash", transitionDuration: 0.2, filter: "crisp", motions: ["zoom-in", "zoom-out", "pan-left", "pan-right"] }),
		texts: [
			{ start: 0, duration: 2, text: "NEW DROP", style: "hype", y: 0, size: 16, motion: "pop" },
		],
	},
	{
		id: "spin-cycle",
		name: "Spin cycle",
		category: "Beat",
		aspect: "1:1",
		description: "Spin and zoom transitions on every beat.",
		palette: ["#11998e", "#38ef7d"],
		musicQuery: "electronic",
		slots: cuts({ durations: Array(8).fill(1), transition: ["spin", "zoom-out"], transitionDuration: 0.3, filter: "vivid", motions: ["pop", "zoom-in"] }),
		texts: [],
	},

	// Promo
	{
		id: "product-launch",
		name: "Product launch",
		category: "Promo",
		aspect: "16:9",
		description: "Clean reveal with headline, feature labels and a call to action.",
		palette: ["#141e30", "#243b55"],
		musicQuery: "cinematic",
		slots: cuts({ durations: [3, 2.5, 2.5, 3], transition: "wipe-left", transitionDuration: 0.5, filter: "clean", motions: ["zoom-out", "pan-left", "pan-right", "zoom-in"] }),
		texts: [
			{ start: 0.3, duration: 2.7, text: "Introducing", style: "minimal", y: -0.2, size: 6, motion: "fade" },
			{ start: 0.6, duration: 2.4, text: "YOUR PRODUCT", style: "poster", y: 0.05, size: 14, motion: "rise" },
			{ start: 3, duration: 2.5, text: "Feature one", style: "label-pill", y: 0.6, size: 6, motion: "slide-left" },
			{ start: 5.5, duration: 2.5, text: "Feature two", style: "label-pill", y: 0.6, size: 6, motion: "slide-left" },
			{ start: 8.3, duration: 2.7, text: "Shop now", style: "label-yellow", y: 0.5, size: 8, motion: "pop" },
		],
	},
	{
		id: "flash-sale",
		name: "Flash sale",
		category: "Promo",
		aspect: "9:16",
		description: "Bold red banner, fast cuts and a price callout.",
		palette: ["#e11d2e", "#ff8a00"],
		musicQuery: "electronic",
		slots: cuts({ durations: [1.5, 1.5, 1.5, 1.5, 2], transition: ["push-up", "zoom-in"], transitionDuration: 0.3, filter: "pop", motions: ["pop", "zoom-in"] }),
		texts: [
			{ start: 0, duration: 8, text: "FLASH SALE", style: "label-red", y: -0.65, size: 9, motion: "slide-left" },
			{ start: 2, duration: 4, text: "50% OFF", style: "impact-yellow", y: 0, size: 22, motion: "pop" },
			{ start: 6, duration: 2, text: "today only", style: "label-white", y: 0.55, size: 6, motion: "pop" },
		],
	},
	{
		id: "breaking-news",
		name: "Breaking news",
		category: "Promo",
		aspect: "16:9",
		description: "News lower third and bold headline over your footage.",
		palette: ["#1f1c2c", "#928dab"],
		musicQuery: "cinematic",
		slots: cuts({ durations: [3, 3, 3], transition: "slide-left", transitionDuration: 0.4, filter: "crisp", motions: ["zoom-in", "none", "zoom-out"] }),
		texts: [
			{ start: 0, duration: 9, text: "BREAKING", style: "label-red", y: 0.62, size: 6, motion: "slide-left" },
			{ start: 0.3, duration: 8.7, text: "Your headline goes here", style: "label-black", y: 0.8, size: 5, motion: "slide-left" },
		],
	},

	// Slideshow
	{
		id: "memories",
		name: "Memories",
		category: "Slideshow",
		aspect: "16:9",
		description: "Eight photos with slow Ken Burns moves and soft dissolves.",
		palette: ["#c79081", "#dfa579"],
		musicQuery: "piano",
		slots: cuts({ durations: Array(8).fill(3), transition: "dissolve", transitionDuration: 1, filter: "faded", motions: ["zoom-in", "pan-right", "zoom-out", "pan-left", "pan-up"] }),
		texts: [
			{ start: 0.5, duration: 4, text: "Memories", style: "script-white", y: 0, size: 16, motion: "fade" },
		],
	},
	{
		id: "polaroid-stack",
		name: "Polaroid",
		category: "Slideshow",
		aspect: "1:1",
		description: "Instant-film grade, pushes and a typewriter caption.",
		palette: ["#e0eafc", "#cfdef3"],
		musicQuery: "lo-fi",
		slots: cuts({ durations: Array(6).fill(2.5), transition: ["push-left", "push-down"], transitionDuration: 0.5, filter: "polaroid", motions: ["zoom-in", "zoom-out"] }),
		texts: [
			{ start: 0.3, duration: 3, text: "summer '26", style: "mono", y: 0.7, size: 6, motion: "fade" },
		],
	},

	// Intro
	{
		id: "channel-intro",
		name: "Channel intro",
		category: "Intro",
		aspect: "16:9",
		description: "Three quick shots then your channel name with a pop.",
		palette: ["#fc466b", "#3f5efb"],
		musicQuery: "electronic",
		slots: cuts({ durations: [0.8, 0.8, 0.8, 2.6], transition: ["zoom-in", "glitch", "flash"], transitionDuration: 0.2, filter: "vivid", motions: ["pop", "zoom-in", "zoom-out", "zoom-in"] }),
		texts: [
			{ start: 2.4, duration: 2.6, text: "YOUR CHANNEL", style: "hype", y: 0, size: 14, motion: "pop" },
			{ start: 3, duration: 2, text: "subscribe", style: "label-red", y: 0.4, size: 5, motion: "rise" },
		],
	},
	{
		id: "title-card",
		name: "Cinematic title",
		category: "Intro",
		aspect: "16:9",
		description: "One slow shot, moody grade and a spaced-out title.",
		palette: ["#000000", "#434343"],
		musicQuery: "cinematic",
		slots: [{ duration: 5, filter: "moody", motion: "zoom-in" }],
		texts: [
			{ start: 0.8, duration: 4, text: "T H E   J O U R N E Y", style: "minimal", y: 0, size: 8, motion: "fade" },
		],
	},
];

export const TEMPLATE_CATEGORIES = [
	"Vlog",
	"Travel",
	"Birthday",
	"Love",
	"Beat",
	"Promo",
	"Slideshow",
	"Intro",
] as const;

export function getTemplate(id: string): TemplateDefinition | undefined {
	return TEMPLATES.find((template) => template.id === id);
}
