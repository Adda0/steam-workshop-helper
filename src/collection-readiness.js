import { isId, isRecord } from './checks.js';
import { publicDataset } from './public-data.js';
import { RIMWORLD_APP_ID } from './replacements.js';

export const STEAM_WORKSHOP_DATABASE = 'https://github.com/RimSort/Steam-Workshop-Database';
export const COMMUNITY_RULES_DATABASE = 'https://github.com/RimSort/Community-Rules-Database';

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const packageKey = (value) => text(value).toLowerCase();
const entry = (record, key) => (record && Object.hasOwn(record, key) ? record[key] : undefined);

function parseDatabase(json, key) {
	const data = JSON.parse(json)?.[key];
	if (!isRecord(data)) throw new Error(`Invalid RimSort ${key} database`);
	return data;
}

// All that is read from a mod here and in active-profile.js: a fifth of the file.
const MOD_FIELDS = ['packageId', 'packageid', 'steamName', 'name', 'appid', 'dependencies'];

function trimDatabase(json) {
	const trimMod = (mod) => isRecord(mod) && Object.fromEntries(MOD_FIELDS.map((field) => [field, mod[field]]));
	const mods = Object.entries(parseDatabase(json, 'database')).map(([id, mod]) => [id, trimMod(mod)]);
	return JSON.stringify({ database: Object.fromEntries(mods) });
}

export const loadSteamWorkshopDatabase = publicDataset(
	'https://raw.githubusercontent.com/RimSort/Steam-Workshop-Database/main/steamDB.json',
	(json) => parseDatabase(json, 'database'),
	trimDatabase,
);
export const loadCommunityRules = publicDataset(
	'https://raw.githubusercontent.com/RimSort/Community-Rules-Database/main/communityRules.json',
	(json) => parseDatabase(json, 'rules'),
);

function dependencyKind(id, target, url) {
	if (
		target?.appid === true ||
		(typeof url === 'string' && /^https:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/.exec(url)?.[1] === id)
	) {
		return 'dlc';
	}
	if (
		isRecord(target) ||
		(typeof url === 'string' &&
			/^https:\/\/steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/\?id=(\d+)(?:[&#]|$)/.exec(
				url,
			)?.[1] === id)
	) {
		return 'workshop';
	}
	return null;
}

function addRequirement(requirements, id, title, requiredBy) {
	let requirement = requirements.get(id);
	if (!requirement) requirements.set(id, (requirement = { id, title: title || id, requiredBy: [] }));
	requirement.requiredBy.push(requiredBy);
}

function collectConflicts(modsByPackage, rules) {
	const pairs = new Map();
	for (const [id, rule] of Object.entries(rules ?? {})) {
		const source = packageKey(id);
		const targets = rule?.incompatibleWith;
		if (!modsByPackage.has(source) || !isRecord(targets)) continue;
		for (const [targetId, rule] of Object.entries(targets)) {
			const target = packageKey(targetId);
			if (target === source || !modsByPackage.has(target)) continue;
			const packages = source < target ? [source, target] : [target, source];
			const key = JSON.stringify(packages);
			let pair = pairs.get(key);
			if (!pair) {
				pair = { mods: packages.map((pkg) => modsByPackage.get(pkg)), notes: new Set() };
				pairs.set(key, pair);
			}
			const note = text(rule?.comment);
			if (note) pair.notes.add(note);
		}
	}
	return [...pairs.values()];
}

// Dependency absence matches Workshop IDs; community conflicts instead refer to package IDs shared by editions.
export function analyzeCollectionReadiness(ids, { database, rules, titles } = {}) {
	const present = new Set();
	for (const id of ids) if (isId(id)) present.add(id);
	const dlc = new Map();
	const outside = new Map();
	const modsByPackage = new Map();
	const coverage = { items: present.size, noEntry: 0, noDependencies: 0, noPackage: 0, unknownDependencies: 0 };
	if (database) {
		for (const id of present) {
			const mod = entry(database, id);
			if (!isRecord(mod) || mod.appid === true) {
				++coverage.noEntry;
				continue;
			}
			const item = { id, title: titles?.get(id) || text(mod.steamName) || text(mod.name) || id };
			const pkg = packageKey(mod.packageId) || packageKey(mod.packageid);
			if (!pkg) ++coverage.noPackage;
			else {
				let mods = modsByPackage.get(pkg);
				if (!mods) modsByPackage.set(pkg, (mods = []));
				mods.push(item);
			}

			if (!isRecord(mod.dependencies)) {
				++coverage.noDependencies;
				continue;
			}
			for (const [dependencyId, dependency] of Object.entries(mod.dependencies)) {
				if (dependencyId === RIMWORLD_APP_ID || dependencyId === id) continue;
				if (!isId(dependencyId) || !Array.isArray(dependency)) {
					++coverage.unknownDependencies;
					continue;
				}
				const target = entry(database, dependencyId);
				const kind = dependencyKind(dependencyId, target, dependency[1]);
				const title = text(dependency[0]) || text(target?.steamName) || text(target?.name);
				if (kind === 'dlc') addRequirement(dlc, dependencyId, title, item);
				else if (kind === 'workshop') {
					if (!present.has(dependencyId)) addRequirement(outside, dependencyId, title, item);
				} else ++coverage.unknownDependencies;
			}
		}
	}
	return {
		dlc: [...dlc.values()],
		outside: [...outside.values()],
		conflicts: collectConflicts(modsByPackage, rules),
		coverage,
	};
}

export function dlcLink(id) {
	return isId(id) ? `https://store.steampowered.com/app/${id}` : '';
}
