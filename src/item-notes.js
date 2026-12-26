import { bbLink } from './bbcode.js';
import { isId, isRecord, isTextList } from './checks.js';
import { downloadJson, makeDialog, makeDialogButton, pickJsonFile, setText } from './dom.js';
import { hooks } from './hooks.js';
import { ITEM_URL_PREFIX } from './steam.js';
import { recordSync } from './sync-record.js';

// Private notes and tags by item ID. They live in script storage, so the
// manager can export and import them for backup.
const NOTES_KEY = 'itemNotes';
export let itemNotes = new Map(Object.entries(GM_getValue(NOTES_KEY, {})));
let notesDialog = null;
let notesList = null;
let noteEditor = null;
let noteEditorTitle = null;
let noteText = null;
let noteTags = null;
let noteDeleteButton = null;
let noteEditingId = null;

// Before every use of the whole list: another tab may have changed it.
function syncNotes() {
	itemNotes = new Map(Object.entries(GM_getValue(NOTES_KEY, {})));
}

function notesChanged() {
	hooks.applyFilter();
	if (notesDialog?.open) renderNotes();
}

function saveNotes() {
	GM_setValue(NOTES_KEY, Object.fromEntries(itemNotes));
	notesChanged();
}

// `value` is { note, tags }, or null to delete the note.
export function setNote(id, value) {
	syncNotes();
	if (value) itemNotes.set(id, value);
	else itemNotes.delete(id);
	saveNotes();
}

// Returns the number of valid notes.
export function importNotes(notes) {
	syncNotes();
	const valid = Object.entries(notes).filter(([, value]) => typeof value?.note === 'string');
	for (const [id, { note, tags }] of valid) {
		itemNotes.set(id, { note, tags: Array.isArray(tags) ? tags.filter((tag) => typeof tag === 'string') : [] });
	}
	saveNotes();
	return valid.length;
}

export const notesBackup = { accepts: isRecord, read: () => GM_getValue(NOTES_KEY, {}), restore: importNotes };

// Written in two browsers before they synced: both texts are kept.
function mergeNotes(mine, theirs) {
	const [longer, shorter] = [mine.note, theirs.note].sort((a, b) => b.length - a.length);
	return {
		note: longer.includes(shorter) ? longer : `${theirs.note}\n\n${mine.note}`,
		tags: [...new Set([...(theirs.tags ?? []), ...(mine.tags ?? [])])],
	};
}

export const notesSync = recordSync(NOTES_KEY, {
	isValid: (id, value) => isId(id) && typeof value?.note === 'string' && isTextList(value.tags ?? []),
	merge: mergeNotes,
	onApply() {
		syncNotes();
		notesChanged();
	},
});

export function openNoteEditor(item) {
	syncNotes();
	noteEditingId = item.id;
	const existing = itemNotes.get(item.id);
	setText(noteEditorTitle, `Note: ${item.title || item.id}`);
	noteText.value = existing?.note ?? '';
	noteTags.value = (existing?.tags ?? []).join(', ');
	noteDeleteButton.style.display = existing ? '' : 'none';
	notesDialog?.close();
	noteEditor.showModal();
	noteText.focus();
}

function saveNote() {
	const note = noteText.value.trim();
	const tags = [
		...new Set(
			noteTags.value
				.split(',')
				.map((tag) => tag.trim())
				.filter(Boolean),
		),
	];
	setNote(noteEditingId, note || tags.length > 0 ? { note, tags } : null);
	noteEditor.close();
}

function renderNotes() {
	const rows = [...itemNotes].map(([id, { note, tags }]) => {
		const row = document.createElement('div');
		row.className = 'swh-list-row';
		const link = bbLink(ITEM_URL_PREFIX + id);
		link.textContent = id;
		const text = document.createElement('span');
		text.textContent = [note, ...(tags ?? []).map((tag) => `#${tag}`)].filter(Boolean).join(' ');
		const edit = makeDialogButton('', 'Edit', () => openNoteEditor({ id, title: id }));
		row.append(link, text, edit);
		return row;
	});
	notesList.replaceChildren(...rows);
	if (rows.length === 0) notesList.textContent = 'No notes yet. Use the pencil on any card.';
}

export function openNotes() {
	syncNotes();
	renderNotes();
	notesDialog.showModal();
}

export function createNotesDialog() {
	notesDialog = makeDialog('notes-list', 'Notes & Tags', 'Close the notes').dialog;
	notesList = document.createElement('div');
	notesList.className = 'swh-dialog-body';
	const notesActions = document.createElement('div');
	notesActions.className = 'swh-dialog-row';
	notesActions.append(
		makeDialogButton('notes-export', 'Export JSON', () => {
			syncNotes();
			downloadJson('workshop-notes.json', { version: 1, notes: Object.fromEntries(itemNotes) });
		}),
		makeDialogButton('notes-import', 'Import JSON', async () => {
			const data = await pickJsonFile();
			if (data?.notes && typeof data.notes === 'object') importNotes(data.notes);
		}),
	);
	notesDialog.append(notesList, notesActions);
	return notesDialog;
}

export function createNoteEditor() {
	const editor = makeDialog('note-editor', 'Item Note', 'Close without saving');
	noteEditor = editor.dialog;
	noteEditorTitle = editor.title;
	noteText = document.createElement('textarea');
	noteText.id = 'hide-subscribed-note-text';
	noteText.className = 'swh-note-input';
	noteText.rows = 4;
	noteText.placeholder = 'Breaks with X, try next run…';
	noteTags = document.createElement('input');
	noteTags.id = 'hide-subscribed-note-tags';
	noteTags.className = 'swh-note-input';
	noteTags.placeholder = 'tags, comma separated';
	noteDeleteButton = makeDialogButton('note-delete', 'Delete Note', () => {
		setNote(noteEditingId, null);
		noteEditor.close();
	});
	const editorBody = document.createElement('div');
	editorBody.className = 'swh-dialog-body';
	editorBody.append(noteText, noteTags);
	const editorActions = document.createElement('div');
	editorActions.className = 'swh-dialog-row';
	editorActions.append(noteDeleteButton, makeDialogButton('note-save', 'Save Note', saveNote));
	noteEditor.append(editorBody, editorActions);
	return noteEditor;
}
