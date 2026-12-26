import { isRecord } from './checks.js';

const sortedKeys = (_key, value) =>
	isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value;

// Tells values apart without keeping them: short ones as they are, others as a
// 53-bit hash (cyrb53).
export function fingerprint(value) {
	const text = JSON.stringify(value, sortedKeys);
	if (text === undefined || text.length <= 16) return text;
	let a = 0xdeadbeef;
	let b = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		a = Math.imul(a ^ code, 2654435761);
		b = Math.imul(b ^ code, 1597334677);
	}
	a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
	b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
	return `#${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
}

// [key, value] pairs as key -> { value, print }.
export const withPrints = (entries) =>
	new Map(entries.map(([key, value]) => [key, { value, print: fingerprint(value) }]));

export const samePrints = (entries, prints) =>
	entries.size === prints.size && [...entries].every(([key, { print }]) => prints.get(key) === print);

// Merges two sides that both started from `base` (key -> print): whichever side
// changed an entry wins, deletions included. If both did, a change outweighs a
// deletion, and two changes go to `merge(mine, theirs)`, or theirs is taken.
// With `copyKey(key, taken)`, mine is kept as well, under the key it returns.
export function mergeEntries({ merge, copyKey }, base, mine, theirs) {
	const merged = new Map();
	const copies = [];
	for (const key of new Set([...theirs.keys(), ...mine.keys()])) {
		const [my, their, before] = [mine.get(key), theirs.get(key), base.get(key)];
		let entry = their;
		if (their?.print === before) entry = my;
		else if (my && my.print !== before && my.print !== their?.print) {
			if (their && copyKey) copies.push([key, my]);
			else if (their && merge) [[, entry]] = withPrints([[key, merge(my.value, their.value)]]);
			else entry = their ?? my;
		}
		if (entry) merged.set(key, entry);
	}
	const known = new Set([...merged.values()].map(({ print }) => print));
	for (const [key, entry] of copies)
		// Already copied by a sync that was cut short.
		if (!known.has(entry.print))
			merged.set(
				copyKey(key, (name) => merged.has(name)),
				entry,
			);
	return merged;
}
