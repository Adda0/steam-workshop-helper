export const RIMWORLD_APP_ID = '294100';
export const REPLACEMENTS_SOURCE = 'https://github.com/emipa606/UseThisInstead';
const REPLACEMENTS_URL = 'https://raw.githubusercontent.com/emipa606/UseThisInstead/master/replacements.json';
const isWorkshopId = (id) => typeof id === 'string' && /^[1-9]\d*$/.test(id);

export function indexReplacements(data) {
	if (!Array.isArray(data?.rules)) throw new Error('Invalid replacement database');
	const index = new Map();
	for (const rule of data.rules) {
		const old = rule?.oldWorkshopId;
		const id = rule?.newWorkshopId;
		if (!isWorkshopId(old) || !isWorkshopId(id) || old === id) continue;
		let matches = index.get(old);
		if (!matches) index.set(old, (matches = []));
		let match = matches.find((entry) => entry.id === id);
		if (!match) {
			match = { id, title: typeof rule.newName === 'string' ? rule.newName.trim() : '', versions: new Set() };
			matches.push(match);
		}
		if (Array.isArray(rule.newVersions)) {
			for (const version of rule.newVersions) {
				if (typeof version === 'string' && /^\d+\.\d+$/.test(version)) match.versions.add(version);
			}
		}
	}
	return index;
}

let replacements;
export function loadReplacements() {
	// Steam's CSP blocks page fetches to GitHub. All matching happens locally.
	replacements ??= new Promise((resolve, reject) => {
		const failed = () => reject(new Error('Replacement database request failed'));
		GM_xmlhttpRequest({
			method: 'GET',
			url: REPLACEMENTS_URL,
			anonymous: true,
			timeout: 10000,
			onload: ({ status, responseText }) => {
				if (status >= 200 && status < 300) resolve(responseText);
				else failed();
			},
			onerror: failed,
			ontimeout: failed,
		});
	})
		.then((text) => indexReplacements(JSON.parse(text)))
		.catch((error) => {
			replacements = undefined;
			throw error;
		});
	return replacements;
}
