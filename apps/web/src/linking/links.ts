import type { Transform } from "@/rendering";
import {
	IDENTITY_TRANSFORM,
	areTransformsClose,
	composeTransforms,
	relativeTransform,
} from "./transform";

/** A finished stretch of following: a parent moved `from` one place `to` another. */
export interface LinkStage {
	from: Transform;
	to: Transform;
}

/**
 * Makes a layer follow another layer.
 *
 * A layer's own values stay as they would be without a link. The link stores
 * where the parent was when it was made (`bind`), and only the parent's
 * movement since then is added. So linking never makes a layer jump and its
 * keyframes never need converting.
 */
export interface LayerLink {
	/** Null when the layer no longer follows anything but keeps `stages`. */
	parentId: string | null;
	bind: Transform;
	/** Movement kept from earlier parents, for layers whose keyframes can't absorb it. */
	stages?: LinkStage[];
}

export interface LinkableElement {
	id: string;
	startTime: number;
	duration: number;
	link?: LayerLink;
	/** The piece that carries on from this one after a split. */
	continuesInto?: string;
}

export type ElementIndex<TElement extends LinkableElement = LinkableElement> =
	ReadonlyMap<string, TElement>;

export type OwnTransformAt<TElement extends LinkableElement> = (params: {
	element: TElement;
	time: number;
}) => Transform;

/** The parent, or the piece of it that is on screen at `time` if it was split. */
function findParentPiece<TElement extends LinkableElement>({
	parentId,
	time,
	index,
}: {
	parentId: string;
	time: number;
	index: ElementIndex<TElement>;
}): TElement | null {
	let piece = index.get(parentId);
	if (!piece) return null;
	const seen = new Set([piece.id]);
	while (piece.continuesInto) {
		const next: TElement | undefined = index.get(piece.continuesInto);
		if (!next || seen.has(next.id) || time < next.startTime) break;
		seen.add(next.id);
		piece = next;
	}
	return piece;
}

/** Where a layer really is on the canvas, after everything it follows. */
export function resolveWorldTransform<TElement extends LinkableElement>({
	element,
	time,
	index,
	ownTransformAt,
	visited = new Set(),
}: {
	element: TElement;
	time: number;
	index: ElementIndex<TElement>;
	ownTransformAt: OwnTransformAt<TElement>;
	visited?: ReadonlySet<string>;
}): Transform {
	return applyLink({
		element,
		transform: ownTransformAt({ element, time }),
		parentWorld: resolveParentWorld({
			element,
			time,
			index,
			ownTransformAt,
			visited,
		}),
	});
}

export function resolveParentWorld<TElement extends LinkableElement>({
	element,
	time,
	index,
	ownTransformAt,
	visited = new Set(),
}: {
	element: TElement;
	time: number;
	index: ElementIndex<TElement>;
	ownTransformAt: OwnTransformAt<TElement>;
	visited?: ReadonlySet<string>;
}): Transform | null {
	if (!element.link?.parentId) return null;
	const parent = findParentPiece({
		parentId: element.link.parentId,
		time,
		index,
	});
	// Loops are refused when linking; this only stops a damaged project from hanging.
	if (!parent || parent.id === element.id || visited.has(parent.id)) {
		return null;
	}
	return resolveWorldTransform({
		element: parent,
		time,
		index,
		ownTransformAt,
		visited: new Set([...visited, element.id]),
	});
}

/** Own values -> canvas. */
export function applyLink({
	element,
	transform,
	parentWorld,
}: {
	element: Pick<LinkableElement, "link">;
	transform: Transform;
	parentWorld: Transform | null;
}): Transform {
	const { link } = element;
	if (!link) return transform;
	const staged = (link.stages ?? []).reduce(
		(current, { from, to }) => carry({ transform: current, from, to }),
		transform,
	);
	return parentWorld
		? carry({ transform: staged, from: link.bind, to: parentWorld })
		: staged;
}

/** Canvas -> own values. The exact inverse of `applyLink`. */
export function removeLink({
	element,
	world,
	parentWorld,
}: {
	element: Pick<LinkableElement, "link">;
	world: Transform;
	parentWorld: Transform | null;
}): Transform {
	const { link } = element;
	if (!link) return world;
	const staged = parentWorld
		? carry({ transform: world, from: parentWorld, to: link.bind })
		: world;
	return (link.stages ?? []).reduceRight(
		(current, { from, to }) => carry({ transform: current, from: to, to: from }),
		staged,
	);
}

function carry({
	transform,
	from,
	to,
}: LinkStage & { transform: Transform }): Transform {
	return composeTransforms({
		parent: to,
		local: relativeTransform({ parent: from, world: transform }),
	});
}

/** Everything `elementId` follows, directly or through other layers, plus itself. */
function collectAncestors({
	elementId,
	index,
}: {
	elementId: string;
	index: ElementIndex;
}): Set<string> {
	const found = new Set<string>();
	const queue = [elementId];
	for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
		if (found.has(id)) continue;
		found.add(id);
		const element = index.get(id);
		if (element?.link?.parentId) queue.push(element.link.parentId);
		if (element?.continuesInto) queue.push(element.continuesInto);
	}
	return found;
}

/** False for a layer itself, a missing layer, or one that already follows the child. */
export function canLink({
	childId,
	parentId,
	index,
}: {
	childId: string;
	parentId: string;
	index: ElementIndex;
}): boolean {
	return (
		index.has(parentId) &&
		!collectAncestors({ elementId: parentId, index }).has(childId)
	);
}

/** True when `elementId` follows any of `ids`, directly or through other layers. */
export function followsAny({
	elementId,
	ids,
	index,
}: {
	elementId: string;
	ids: ReadonlySet<string>;
	index: ElementIndex;
}): boolean {
	const parentId = index.get(elementId)?.link?.parentId;
	if (!parentId) return false;
	const ancestors = collectAncestors({ elementId: parentId, index });
	return [...ids].some((id) => id !== elementId && ancestors.has(id));
}

export interface LinkChange {
	link: LayerLink | undefined;
	/** New own values, when the layer has no movement keyframes to protect. */
	transform?: Transform;
}

/** Stops following while leaving the layer exactly where it is. */
export function detach({
	element,
	ownTransform,
	parentWorld,
	hasTransformKeyframes,
}: {
	element: Pick<LinkableElement, "link">;
	ownTransform: Transform;
	parentWorld: Transform | null;
	hasTransformKeyframes: boolean;
}): LinkChange {
	const { link } = element;
	if (!link) return { link: undefined };

	if (!hasTransformKeyframes) {
		const world = applyLink({ element, transform: ownTransform, parentWorld });
		return {
			link: undefined,
			transform: { ...world, rotate: wrapDegrees(world.rotate) },
		};
	}

	const stages = [...(link.stages ?? [])];
	if (
		parentWorld &&
		!areTransformsClose({ left: link.bind, right: parentWorld })
	) {
		stages.push({ from: link.bind, to: parentWorld });
	}
	return {
		link:
			stages.length > 0
				? { parentId: null, bind: IDENTITY_TRANSFORM, stages }
				: undefined,
	};
}

/** Starts following `parentId`, leaving the layer exactly where it is. */
export function attach({
	parentId,
	newParentWorld,
	...current
}: {
	parentId: string;
	newParentWorld: Transform;
	element: Pick<LinkableElement, "link">;
	ownTransform: Transform;
	parentWorld: Transform | null;
	hasTransformKeyframes: boolean;
}): LinkChange {
	const detached = detach(current);
	return {
		transform: detached.transform,
		link: {
			parentId,
			bind: newParentWorld,
			...(detached.link?.stages ? { stages: detached.link.stages } : {}),
		},
	};
}

function wrapDegrees(degrees: number): number {
	return Math.abs(degrees) <= 360 ? degrees : degrees % 360;
}

/** Points links at copies: a copied child follows the copied parent if there is one. */
export function remapLinkIds<TElement extends LinkableElement>({
	element,
	idMap,
}: {
	element: TElement;
	idMap: ReadonlyMap<string, string>;
}): TElement {
	if (!element.link && !element.continuesInto) return element;
	const { link, continuesInto, ...rest } = element;
	const parentId = link?.parentId;
	const nextPiece = continuesInto ? idMap.get(continuesInto) : undefined;
	return {
		...rest,
		...(link
			? {
					link: {
						...link,
						parentId: parentId ? (idMap.get(parentId) ?? parentId) : null,
					},
				}
			: {}),
		...(nextPiece ? { continuesInto: nextPiece } : {}),
	} as TElement;
}

/** Updates every reference to layers whose id changed (trimming away a left half does this). */
export function renameLinkIds<TElement extends LinkableElement>({
	element,
	renamed,
}: {
	element: TElement;
	renamed: ReadonlyMap<string, string>;
}): TElement {
	const parentId = element.link?.parentId;
	const nextParentId = parentId ? renamed.get(parentId) : undefined;
	const nextPiece = element.continuesInto
		? renamed.get(element.continuesInto)
		: undefined;
	if (!nextParentId && !nextPiece) return element;
	return {
		...element,
		...(element.link && nextParentId
			? { link: { ...element.link, parentId: nextParentId } }
			: {}),
		...(nextPiece ? { continuesInto: nextPiece } : {}),
	};
}

/**
 * What should happen to a layer whose parent is no longer there: follow the
 * next surviving piece of a split parent, or let go and stay in place.
 * Returns null when nothing needs doing.
 */
export function resolveMissingParent<TElement extends LinkableElement>({
	element,
	before,
	after,
	time,
	ownTransformAt,
	hasTransformKeyframes,
}: {
	element: TElement;
	before: ElementIndex<TElement>;
	after: ElementIndex<TElement>;
	time: number;
	ownTransformAt: OwnTransformAt<TElement>;
	hasTransformKeyframes: boolean;
}): LinkChange | null {
	const { link } = element;
	if (!link?.parentId || after.has(link.parentId)) return null;

	const seen = new Set<string>();
	let piece = before.get(link.parentId);
	while (piece && !after.has(piece.id) && !seen.has(piece.id)) {
		seen.add(piece.id);
		piece = piece.continuesInto ? before.get(piece.continuesInto) : undefined;
	}
	if (piece && after.has(piece.id)) {
		return { link: { ...link, parentId: piece.id } };
	}

	// Judge the position at a moment when the layer is actually on screen.
	const visibleTime = Math.max(
		element.startTime,
		Math.min(element.startTime + element.duration - 1, time),
	);
	return detach({
		element,
		ownTransform: ownTransformAt({ element, time: visibleTime }),
		parentWorld: resolveParentWorld({
			element,
			time: visibleTime,
			index: before,
			ownTransformAt,
		}),
		hasTransformKeyframes,
	});
}
