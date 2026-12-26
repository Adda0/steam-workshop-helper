import { publicDataset } from './public-data.js';
import { ITEM_URL_PREFIX } from './steam.js';

export const VERSION_REPORT_SOURCE = 'https://github.com/emipa606/NoVersionWarning/blob/main/MODS.md';
export const MULTIPLAYER_SOURCE = 'https://github.com/General1337/RimworldMP-Compatibility/blob/main/COMPATIBILITY.md';
const VERSION_REPORT_URL = 'https://raw.githubusercontent.com/emipa606/NoVersionWarning/main/MODS.md';
const MULTIPLAYER_URL = 'https://raw.githubusercontent.com/General1337/RimworldMP-Compatibility/main/COMPATIBILITY.md';

const headingPattern = /^#{1,6}(?:\s+(.*))?$/;
const workshopLinkTarget = `](${ITEM_URL_PREFIX}`;

function workshopId(link) {
	if (!link.startsWith('[') || !link.endsWith(')')) return undefined;
	const target = link.lastIndexOf(workshopLinkTarget);
	if (target <= 1) return undefined;
	const id = link.slice(target + workshopLinkTarget.length, -1);
	return /^[1-9]\d*$/.test(id) ? id : undefined;
}

function bulletWorkshopId(line) {
	return line.startsWith('- ') ? workshopId(line.slice(2)) : undefined;
}

export function parseVersionReports(markdown) {
	const reports = new Map();
	let version;
	for (const rawLine of markdown.split('\n')) {
		const line = rawLine.trim();
		const heading = headingPattern.exec(line);
		if (heading) {
			version = /^\d+\.\d+$/.test(heading[1]) ? heading[1] : undefined;
			continue;
		}
		if (!version) continue;
		const id = bulletWorkshopId(line);
		if (!id) continue;
		const versions = reports.get(id);
		if (!versions) reports.set(id, [version]);
		else if (!versions.includes(version)) versions.push(version);
	}
	return reports;
}

const WORKS = 'Works in testing';
const KNOWN_ISSUES = 'Mods with known issues';
const COMMUNITY_CLEAN = 'Community-clean';
const multiplayerHeaders = new Map([
	[WORKS, 'Mod|Tested|Mod version|RimWorld tested|Multiplayer tested'],
	[KNOWN_ISSUES, 'Mod|Status|Tested|Mod version|Known issue'],
]);
const knownIssueStatuses = new Set(['Partial', 'Broken', 'Broken upstream']);

function detail(value, label) {
	if (!value || value === '—' || value === '-') return '';
	const text = value
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/<\/?[a-z][^>]*>/gi, ' ')
		.replace(/&nbsp;/g, ' ')
		.replace(/\\\||&#124;/g, '|')
		.replace(/\s+/g, ' ')
		.trim();
	return label && text ? `${label} ${text}` : text;
}

function multiplayerReport(section, cells) {
	if (section === WORKS) {
		const [, tested, modVersion, rimWorld, multiplayer] = cells;
		return {
			status: WORKS,
			context: [
				detail(tested, 'Tested'),
				detail(modVersion, 'Mod version'),
				detail(rimWorld, 'RimWorld'),
				detail(multiplayer, 'Multiplayer'),
			]
				.filter(Boolean)
				.join(' · '),
		};
	}
	const [, status, tested, modVersion, issue] = cells;
	if (!knownIssueStatuses.has(status)) return undefined;
	return {
		status,
		context: [detail(tested, 'Tested'), detail(modVersion, 'Mod version'), detail(issue)]
			.filter(Boolean)
			.join(' · '),
	};
}

export function parseMultiplayerReports(markdown) {
	const reports = new Map();
	let section;
	let header;
	let inTable = false;
	for (const rawLine of markdown.split('\n')) {
		const line = rawLine.trim();
		const heading = headingPattern.exec(line);
		if (heading) {
			section = heading[1];
			header = multiplayerHeaders.get(section);
			inTable = false;
			continue;
		}
		if (section === COMMUNITY_CLEAN) {
			const id = bulletWorkshopId(line);
			if (id && !reports.has(id)) {
				reports.set(id, {
					status: COMMUNITY_CLEAN,
					context: 'Ran cleanly in repeated multiplayer sessions; full compatibility testing still pending.',
				});
			}
			continue;
		}
		if (!header || !line.startsWith('|')) {
			inTable = false;
			continue;
		}
		const cells = line
			.slice(1, line.endsWith('|') ? -1 : undefined)
			.split(/(?<!\\)\|/)
			.map((cell) => cell.trim());
		if (cells[0] === 'Mod') {
			inTable = cells.join('|') === header;
			continue;
		}
		if (!inTable) continue;
		const id = workshopId(cells[0]);
		if (!id) continue;
		const report = multiplayerReport(section, cells);
		if (report) reports.set(id, report);
	}
	return reports;
}

export const loadVersionReports = publicDataset(VERSION_REPORT_URL, parseVersionReports);
export const loadMultiplayerReports = publicDataset(MULTIPLAYER_URL, parseMultiplayerReports);
