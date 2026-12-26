import { bbLink } from './bbcode.js';
import {
	analyzeCollectionReadiness,
	COMMUNITY_RULES_DATABASE,
	dlcLink,
	STEAM_WORKSHOP_DATABASE,
} from './collection-readiness.js';
import { itemLink } from './item-list.js';

function report(box, text) {
	const line = document.createElement('div');
	line.textContent = text;
	box.append(line);
}

function source(label, url) {
	const link = bbLink(url);
	link.textContent = label;
	return link;
}

function readinessList(box, title, entries, empty, renderRow) {
	const heading = document.createElement('strong');
	heading.textContent = entries.length ? `${title} (${entries.length})` : title;
	box.append(heading);
	if (!entries.length) {
		report(box, empty);
		return;
	}
	const list = document.createElement('ul');
	for (const entry of entries) {
		const row = document.createElement('li');
		renderRow(row, entry);
		list.append(row);
	}
	box.append(list);
}

function modLinks(row, mods) {
	mods.forEach((mod, i) => {
		if (i) row.append(', ');
		row.append(itemLink(mod.id, mod.title));
	});
}

function requirementRow(dlc) {
	return (row, { id, title, requiredBy }) => {
		row.append(dlc ? source(title, dlcLink(id)) : itemLink(id, title), ' — required by ');
		modLinks(row, requiredBy);
	};
}

function conflictRow(row, { mods, notes }) {
	mods.forEach((editions, i) => {
		if (i) row.append(' × ');
		modLinks(row, editions);
		if (editions.length > 1) row.append(' (same package ID)');
	});
	if (notes.size) row.append(` — ${[...notes].join('; ')}`);
}

export function renderCollectionReadiness(box, ids, { database, rules, titles, complete }) {
	const { dlc, outside, conflicts, coverage } = analyzeCollectionReadiness(ids, { database, rules, titles });
	box.replaceChildren();
	const sources = document.createElement('div');
	sources.append(
		'Sources: ',
		source('RimSort Steam Workshop Database', STEAM_WORKSHOP_DATABASE),
		' and ',
		source('RimSort Community Rules Database', COMMUNITY_RULES_DATABASE),
	);
	box.append(sources);

	if (!complete)
		report(
			box,
			'Steam could not provide the full collection. Only items listed on this page are included; nested items may be missing.',
		);
	report(
		box,
		`Direct requirements and known conflicts only · ${coverage.items} items in scope. This does not verify DLC ownership or what is installed.`,
	);
	if (!database)
		report(
			box,
			'The Steam Workshop Database could not be loaded; requirements and conflict matches could not be checked. Try again.',
		);
	if (!rules)
		report(box, 'The Community Rules Database could not be loaded; conflicts could not be checked. Try again.');

	if (database) {
		if (coverage.noEntry) report(box, `No Steam Workshop Database entry for ${coverage.noEntry} of these items.`);
		if (coverage.noDependencies)
			report(box, `No dependency information for ${coverage.noDependencies} of the matched items.`);
		if (coverage.unknownDependencies)
			report(box, `${coverage.unknownDependencies} recorded requirements could not be identified.`);
		if (coverage.noPackage)
			report(
				box,
				`No package IDs for ${coverage.noPackage} of the matched items; they could not be checked for conflicts.`,
			);

		readinessList(
			box,
			'DLC requirements',
			dlc,
			'No direct DLC requirements found in the available data.',
			requirementRow(true),
		);
		readinessList(
			box,
			complete
				? 'Workshop dependencies outside the collection'
				: 'Workshop dependencies not among the checked items',
			outside,
			'No direct Workshop dependencies outside the checked items found in the available data.',
			requirementRow(false),
		);
		if (rules)
			readinessList(
				box,
				'Known pairwise conflicts',
				conflicts,
				'No pairwise conflicts found in the available data.',
				conflictRow,
			);
	}
	report(box, 'The databases are incomplete. An empty conflict list is not a compatibility guarantee.');
}
