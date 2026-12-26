// Syncs a stored object entry by entry. See PARTS in sync.js for `rules`;
// `onApply` runs once changes from elsewhere are stored.
export const recordSync = (key, { onApply = () => {}, ...rules }) => ({
	keys: [key],
	read: () => Object.entries(GM_getValue(key, {})),
	apply(changes) {
		const record = GM_getValue(key, {});
		for (const [name, value] of changes) {
			if (value === undefined) delete record[name];
			else record[name] = value;
		}
		GM_setValue(key, record);
		onApply();
	},
	...rules,
});
