import { activeListMatch } from './active-profile-status.js';
import { itemDetails } from './details.js';
import { itemNotes } from './item-notes.js';
import { COMPACT_NUMBER, FULL_NUMBER } from './number-formats.js';
import { RIMWORLD_APP_ID } from './replacements.js';
import { settings } from './settings.js';
import { trackedTitles } from './tracked-collections.js';
import { itemVersions, matchesVersion, version } from './versions.js';

const RELATIVE_TIME = new Intl.RelativeTimeFormat('en');
const AGE_UNITS = [
	['year', 365],
	['month', 30],
	['week', 7],
	['day', 1],
];

export function ago(seconds) {
	const days = Math.floor((Date.now() / 1000 - seconds) / 86400);
	const unit = AGE_UNITS.find(([, length]) => days >= length);
	return unit ? RELATIVE_TIME.format(-Math.floor(days / unit[1]), unit[0]) : 'less than a day ago';
}

function infoLine(details) {
	const versions = itemVersions(details);
	const { subscriptions, lifetime_subscriptions: lifetime } = details;
	const subs = `${COMPACT_NUMBER.format(subscriptions)} ${subscriptions === 1 ? 'sub' : 'subs'}`;
	const text = [`updated ${ago(details.time_updated)}`, subs];
	const title = [`Updated ${new Date(details.time_updated * 1000).toLocaleDateString()}`];
	if (versions.length > 0) {
		const more = versions.length > 2 ? ` +${versions.length - 2}` : '';
		text.unshift(versions.slice(0, 2).join(', ') + more);
		title.unshift(`Tagged for ${versions.join(', ')}`);
	}
	if (lifetime > 0) {
		// Rounded down, so 100% means that nobody left.
		text.push(`${Math.min(100, Math.floor((subscriptions / lifetime) * 100))}% kept`);
		title.push(
			`${FULL_NUMBER.format(subscriptions)} current of ${FULL_NUMBER.format(lifetime)} lifetime subscribers`,
		);
	}
	return { className: 'swh-note-info', parts: text, title: title.join('\n') };
}

// Authors often warn about conflicts in the description. Surface the
// sentence as a badge only; a heuristic must never hide an item.
const CONFLICT_PATTERN = /incompatib|not compatible|conflicts? with|doesn'?t work with|do not use with/i;
export function conflictHint(description) {
	if (!description || !CONFLICT_PATTERN.test(description)) return null;
	// Without BBCode: a link's address has dots that would end the sentence.
	const text = description.replaceAll('[*]', '\n').replace(/\[\/?[a-z][^\]]*\]/gi, '');
	const sentence = text.split(/(?<=[.!?\n])/).find((part) => CONFLICT_PATTERN.test(part));
	return sentence?.trim().slice(0, 300) || null;
}

// The lines this script adds to a card.
function noteLines(item) {
	const d = itemDetails.get(item.id);
	const lines = [];
	// undefined: details still loading, so nothing is known yet.
	if (settings.versionMode === 'badge' && d !== undefined && !matchesVersion(item)) {
		const versions = d ? itemVersions(d) : [];
		lines.push({
			className: 'swh-note-badge',
			text: d ? `Not Tagged ${version}` : 'Version Unknown',
			title: versions.length > 0 ? `Tagged for ${versions.join(', ')}` : 'No game version tags',
		});
	}
	if (settings.cardInfo && d) lines.push(infoLine(d));
	const conflict = d && conflictHint(d.description);
	if (conflict) lines.push({ className: 'swh-note-badge', text: 'Conflict Hint', title: conflict });
	const collections = trackedTitles(item.id);
	if (collections.length > 0) {
		lines.push({
			className: 'swh-note-info',
			text: `In ${collections.length} tracked collection${collections.length === 1 ? '' : 's'}`,
			title: collections.join('\n'),
		});
	}
	const active = String(item.appid) === RIMWORLD_APP_ID ? activeListMatch(item.id) : '';
	if (active) lines.push({ className: 'swh-note-badge', text: active, title: 'Imported active-list snapshot' });
	const note = itemNotes.get(item.id);
	if (note) {
		const tags = (note.tags ?? []).map((tag) => `#${tag}`).join(' ');
		lines.push({
			className: 'swh-note-info',
			text: [note.note, tags].filter(Boolean).join(' '),
			title: 'Your private note',
		});
	}
	return lines;
}

// Untouched while its text stays the same, so the mutation observer settles.
export function updateNote(card, item) {
	const lines = noteLines(item);
	const key = lines.map(({ text, parts }) => text ?? parts.join(' · ')).join('\n');
	const old = card.querySelector('.swh-note');
	if ((old?.dataset.key ?? '') === key) return;
	old?.remove();
	if (!key) return;
	const note = document.createElement('div');
	note.className = 'swh-note';
	note.dataset.key = key;
	for (const { className, text, parts, title } of lines) {
		const line = document.createElement('div');
		line.className = className;
		line.title = title;
		if (text) line.textContent = text;
		// A narrow card wraps between the parts, never inside one. No
		// parts.entries(): Prototype.js on old pages replaces it.
		else
			parts.forEach((part, index) => {
				const span = document.createElement('span');
				span.textContent = index === 0 ? part : `· ${part}`;
				line.append(span, index < parts.length - 1 ? ' ' : '');
			});
		note.append(line);
	}
	// Collection rows are laid out sideways: use their text column, above the
	// description that fills the rest of it.
	const column = card.querySelector('.collectionItemDetails');
	if (column) column.insertBefore(note, column.querySelector(':scope > .workshopItemShortDesc'));
	else card.append(note);
}
