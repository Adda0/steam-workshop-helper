import { isRecord, isTextList } from './checks.js';
import { hooks } from './hooks.js';

const PROFILE_KEY = 'activeProfile';

// A read-only snapshot of what RimWorld's ModsConfig lists as active, pasted
// from a ModsConfig.xml, RimStack/RimSort text list or RimSort JSON list.
// Only used for badges and comparisons; nothing subscribes or sorts mods.
export let activeProfile = GM_getValue(PROFILE_KEY, null);
export let activeWorkshopIds = new Set(activeProfile?.workshopIds ?? []);
export let activePackageMatches = new Set(activeProfile?.matchedIds ?? []);

export function setActiveProfile(profile) {
	activeProfile = profile;
	activeWorkshopIds = new Set(profile?.workshopIds ?? []);
	activePackageMatches = new Set(profile?.matchedIds ?? []);
	GM_setValue(PROFILE_KEY, profile);
	hooks.applyFilter();
	hooks.updateReviewButtons();
}

// RimSort's steamDB maps workshop ID -> packageId; the comparison runs in
// the browser, against the already-loaded database. The matches are stored with
// the list, so later pages show them without loading the database.
export function matchActivePackages(database) {
	if (!database || !activeProfile) return (activePackageMatches = new Set());
	const wanted = new Set(activeProfile.packageIds);
	const matchedIds = [];
	for (const [id, mod] of Object.entries(database)) {
		const pkg = String(mod?.packageId ?? mod?.packageid ?? '').toLowerCase();
		if (pkg && wanted.has(pkg)) matchedIds.push(id);
	}
	setActiveProfile({ ...activeProfile, matchedIds });
	return activePackageMatches;
}

const isProfile = ({ at, packageIds, workshopIds, matchedIds = [] }) =>
	Number.isFinite(at) && [packageIds, workshopIds, matchedIds].every(isTextList);

function restoreActiveProfile(profile) {
	if (!isProfile(profile)) return 0;
	const { at, packageIds, workshopIds, matchedIds = [] } = profile;
	setActiveProfile({ at, packageIds, workshopIds, matchedIds });
	return 1;
}

export const activeProfileBackup = {
	accepts: isRecord,
	read: () => GM_getValue(PROFILE_KEY, null),
	restore: restoreActiveProfile,
};

export const activeProfileSync = {
	keys: [PROFILE_KEY],
	read: () => Object.entries({ list: GM_getValue(PROFILE_KEY, null) }).filter(([, profile]) => profile),
	isValid: (key, value) => key === 'list' && isRecord(value) && isProfile(value),
	merge: (mine, theirs) => (mine.at > theirs.at ? mine : theirs),
	apply: (changes) => setActiveProfile(changes.get('list') ?? null),
};

const PACKAGE_ID = /^[a-z0-9][a-z0-9._-]*\.[a-z0-9._-]+$/i;

function packageIdToken(token) {
	const value = token.trim().toLowerCase();
	// Bare numbers are app versions ("1.6"), not package IDs.
	return PACKAGE_ID.test(value) && /[a-z]/i.test(value) ? value : null;
}

function addIds(result, ids) {
	for (const id of ids) {
		const pkg = packageIdToken(id);
		if (pkg) result.packageIds.add(pkg);
	}
}

// Accepts every list RimStack reads itself, plus RimWorld ModsConfig XML:
// `packageid: x` / `{packageid: x}`, `Name [packageid][url]`, bare package
// IDs one per line, `<li>packageid</li>`, and RimSort's JSON list format.
export function parseActiveList(text) {
	const result = { packageIds: new Set(), workshopIds: new Set() };
	const trimmed = text.trim();
	if (!trimmed) return result;
	if (trimmed.startsWith('{')) {
		try {
			const json = JSON.parse(trimmed);
			const mods = json?.activeMods ?? json?.ModsConfigData?.activeMods;
			const entries = Array.isArray(mods) ? mods : (mods?.li ?? []);
			if (Array.isArray(entries))
				addIds(
					result,
					entries.map((entry) => String(entry)),
				);
			return result;
		} catch {
			return result;
		}
	}
	for (const match of trimmed.matchAll(/packageid\s*:\s*([a-z0-9._-]+)/gi)) {
		const pkg = packageIdToken(match[1]);
		if (pkg) result.packageIds.add(pkg);
	}
	for (const match of trimmed.matchAll(/\[([a-z0-9._-]+\.[a-z0-9._-]+)\]/gi)) {
		const pkg = packageIdToken(match[1]);
		if (pkg) result.packageIds.add(pkg);
	}
	for (const match of trimmed.matchAll(/<li>\s*([^<]+?)\s*<\/li>/gi)) {
		const pkg = packageIdToken(match[1]);
		if (pkg) result.packageIds.add(pkg);
	}
	for (const line of trimmed.split(/\r?\n/)) {
		const pkg = packageIdToken(line);
		if (pkg) result.packageIds.add(pkg);
	}
	for (const match of trimmed.matchAll(/filedetails\/\?id=(\d+)/g)) result.workshopIds.add(match[1]);
	return result;
}
