/**
 * Lets a call in a batch use what an earlier one answered, such as the id of
 * an element it added: {"$ref": "0.element.id"} is `element.id` in the answer
 * to the first call.
 */
export function resolveReferences({
	value,
	answers,
}: {
	value: unknown;
	answers: readonly unknown[];
}): unknown {
	if (Array.isArray(value)) {
		return value.map((item) => resolveReferences({ value: item, answers }));
	}
	if (typeof value !== "object" || value === null) return value;
	if ("$ref" in value && Object.keys(value).length === 1) {
		return readAnswer({ path: String(value.$ref), answers });
	}
	return Object.fromEntries(
		Object.entries(value).map(([key, item]) => [
			key,
			resolveReferences({ value: item, answers }),
		]),
	);
}

function readAnswer({
	path,
	answers,
}: {
	path: string;
	answers: readonly unknown[];
}): unknown {
	let current: unknown = answers;
	for (const key of path.split(".")) {
		current =
			typeof current === "object" && current !== null && Object.hasOwn(current, key)
				? (current as Record<string, unknown>)[key]
				: undefined;
	}
	if (current === undefined) {
		throw new Error(`Nothing found for {"$ref": "${path}"}`);
	}
	return current;
}
