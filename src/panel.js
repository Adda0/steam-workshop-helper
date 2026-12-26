import { createActiveProfileDialog, openActiveProfile } from './active-profile-dialog.js';
import { createBackupDialog, openBackup } from './backup-dialog.js';
import { subscribeToListedItems } from './bulk-subscribe.js';
import { changeLoadOnScroll, collectPages, forgetCollected } from './collect.js';
import { createCollectionDialog, openCollection } from './collection-tools.js';
import { createItemCompatibility } from './compatibility-reports.js';
import { addDetailsItemToCompare, createCompareDialog, openCompare } from './compare-dialog.js';
import { COPY_FORMATS } from './copy-formats.js';
import { setControlLabel } from './dom.js';
import { applyFilter } from './filter-pass.js';
import { createHideRulesDialog, openHideRules } from './hide-rules.js';
import { icon } from './icons.js';
import { createNoteEditor, createNotesDialog, openNoteEditor, openNotes } from './item-notes.js';
import { changeCollectCount, copyListedItems, openListedItems } from './list-actions.js';
import { listedItems } from './listing.js';
import { createManagerExportDialog, openManagerExport } from './manager-export.js';
import { createNotInterestedDialog, openNotInterested } from './not-interested-dialog.js';
import { IS_PAGED_LIST, ITEM_SUBSCRIBE_SELECTOR } from './page.js';
import { ui } from './panel-parts.js';
import { makeMovable } from './panel-position.js';
import {
	updateButton,
	updateCollectButtons,
	updateCopyButton,
	updateOpenButton,
	updatePanelLayout,
	updateReviewButtons,
	updateSubscribeAllButton,
	updateVersionSelects,
} from './panel-updates.js';
import { createPasteDialog, openPasteList } from './paste-list.js';
import { createPreview, openCardPreview } from './preview.js';
import { closeConfig, createRailPanel } from './rail.js';
import { createItemReplacements } from './replacement-suggestions.js';
import { saveReview } from './review-queue.js';
import { createReviewChoice, createReviewSummary, leavePage, rejectPage, resumeReview, startReview } from './review.js';
import { changeSeenMode, clearSeen } from './seen.js';
import { AGE_FILTERS, FILTER_MODES, saveSetting, SEEN_MODES, settings, VERSION_MODES } from './settings.js';
import { SORTS } from './sorts.js';
import { PANEL_CSS } from './styles.js';
import { createSubscriptionsDialog, openSubscriptions } from './subscriptions.js';
import { changeCardInfo, changeVersion, changeVersionMode, viewDetailsChanged } from './view-details.js';

function setPanelMode(mode) {
	saveSetting('panelMode', mode);
	closeConfig();
	updatePanelLayout();
}

const LIST_BUTTON_STYLE = `
	color: #ffffff;
	border: none;
	padding: 6px 14px;
	border-radius: 2px;
	cursor: pointer;
	font-size: 13px;
	font-weight: bold;
	white-space: nowrap;
	background: #2a475e;
`;
const SELECT_STYLE = `
	color: #ffffff;
	background: #2a475e;
	border: none;
	border-radius: 2px;
	font-size: 13px;
	cursor: pointer;
`;
const LABEL_STYLE = `
	display: flex;
	align-items: center;
	color: #c6d4df;
	font-size: 12px;
	cursor: pointer;
`;
const ROW_STYLE = 'display: flex; gap: 4px;';
const CENTERED_ROW_STYLE = 'display: flex; align-items: center; gap: 4px;';

function makeControl(tag, id) {
	const control = document.createElement(tag);
	control.id = `hide-subscribed-${id}`;
	return control;
}

function makeButton(id, onClick) {
	const button = makeControl('button', id);
	button.type = 'button';
	button.addEventListener('click', onClick);
	return button;
}

function makeListButton(id, title, onClick, extraStyle = '') {
	const button = makeControl('button', id);
	if (title) button.title = title;
	button.style.cssText = LIST_BUTTON_STYLE + extraStyle;
	button.addEventListener('click', onClick);
	return button;
}

// `options` maps values to { label }; without them the select stays empty.
function makeSelect(id, title, options, selected, onChange) {
	const select = makeControl('select', id);
	select.title = title;
	select.style.cssText = SELECT_STYLE;
	for (const [value, { label }] of Object.entries(options))
		select.add(new Option(label, value, false, value === selected));
	select.addEventListener('change', () => onChange(select.value));
	return select;
}

function makeCheckbox(id, checked, onChange) {
	const checkbox = document.createElement('input');
	checkbox.type = 'checkbox';
	checkbox.id = `hide-subscribed-${id}`;
	checkbox.checked = checked;
	checkbox.addEventListener('change', () => onChange(checkbox.checked));
	return checkbox;
}

function makeLabel(title, control, text) {
	const label = document.createElement('label');
	label.title = title;
	label.style.cssText = LABEL_STYLE;
	label.append(control, text);
	return label;
}

function makeRow(style, ...controls) {
	const row = document.createElement('div');
	row.style.cssText = style;
	row.append(...controls);
	return row;
}

function createHeader(moveButton) {
	// Makes the "selectors went stale again" failure mode obvious instead of
	// silent: it reads "no items found" or "0/30 subscribed". It sits in the
	// header, so it stays visible while the panel is collapsed.
	ui.status = makeControl('div', 'status');
	ui.status.style.cssText = 'flex: 1; color: #8f98a0; font-size: 11px;';
	ui.collapseButton = makeButton('collapse', () =>
		setPanelMode(settings.panelMode === 'collapsed' ? 'wide' : 'collapsed'),
	);
	ui.layoutButton = makeButton('layout', () => setPanelMode(settings.panelMode === 'rail' ? 'wide' : 'rail'));
	for (const button of [ui.layoutButton, ui.collapseButton]) button.className = 'swh-header-button';

	ui.header = makeControl('div', 'header');
	ui.header.style.cssText = 'display: flex; align-items: center; justify-content: flex-end;';
	ui.header.append(ui.status, moveButton, ui.layoutButton, ui.collapseButton);
	return ui.header;
}

function createFilterRow() {
	ui.button = makeControl('button', 'toggle');
	ui.button.style.cssText = `
		color: #ffffff;
		border: none;
		padding: 6px 14px;
		border-radius: 2px;
		cursor: pointer;
		font-size: 13px;
		font-weight: bold;
		white-space: nowrap;
		flex: 1;
	`;
	ui.button.addEventListener('click', () => {
		saveSetting('filterEnabled', !settings.filterEnabled);
		updateButton();
		applyFilter();
	});
	ui.modeSelect = makeSelect(
		'filter-mode',
		'What the filter does with subscribed items',
		FILTER_MODES,
		settings.filterMode,
		(value) => {
			saveSetting('filterMode', value);
			updateButton();
			applyFilter();
		},
	);
	return makeRow(ROW_STYLE, ui.button, ui.modeSelect);
}

function createReviewStartRow() {
	ui.reviewButton = makeListButton(
		'review-start',
		'Go through the listed items one at a time in a light preview; asks first if a review is unfinished',
		() => startReview(listedItems),
		'flex: 1;',
	);
	ui.resumeButton = makeListButton('review-resume', 'Continue the unfinished review where you left it', resumeReview);
	const pasteButton = makeListButton(
		'paste',
		'Review a pasted list of item IDs or URLs, or every item of a collection',
		openPasteList,
	);
	pasteButton.textContent = 'List';
	return makeRow(ROW_STYLE, ui.reviewButton, ui.resumeButton, pasteButton);
}

// The buttons that open a dialog of their own.
function createToolButtons() {
	ui.notInterestedButton = makeListButton(
		'not-interested',
		'Show the items hidden as not interesting, and restore them',
		openNotInterested,
	);
	ui.compareButton = makeListButton(
		'compare',
		'Show the picked items side by side, one row each: update, size, subscribers and ratios',
		openCompare,
	);
	ui.notesButton = makeListButton('notes', 'Your private notes and tags, with JSON export and import', openNotes);
	ui.hideRulesButton = makeListButton(
		'hide-rules',
		'Hide items for good by title or description keyword, or by author',
		openHideRules,
	);
	ui.subsButton = makeListButton(
		'subscriptions',
		'Your subscribed items: load them from Steam and manage them',
		openSubscriptions,
	);
	ui.collectionButton = makeListButton(
		'collection',
		'Collection tools: what you have, and the size of what you are missing',
		openCollection,
	);
	ui.collectionButton.textContent = 'Collection';
	ui.managerExportButton = makeListButton(
		'manager-export',
		'Copy listed RimWorld items for RimStack or RimSort',
		() => openManagerExport(),
	);
	ui.managerExportButton.textContent = 'Copy for Mod Manager';
	ui.activeProfileButton = makeListButton(
		'active-profile',
		'Import a RimWorld active-list snapshot',
		openActiveProfile,
	);
	ui.activeProfileButton.textContent = 'Import Active List';
	ui.backupButton = makeListButton(
		'backup',
		'Save your settings, notes, rules and lists to a file, or restore them',
		openBackup,
	);
	return [
		ui.notInterestedButton,
		ui.compareButton,
		ui.notesButton,
		ui.hideRulesButton,
		ui.subsButton,
		ui.collectionButton,
		ui.managerExportButton,
		ui.activeProfileButton,
		ui.backupButton,
	];
}

function createCopyRow() {
	ui.copyButton = makeListButton('copy-all', '', copyListedItems, 'flex: 1;');
	ui.formatSelect = makeSelect(
		'copy-format',
		'What to copy for each listed item',
		COPY_FORMATS,
		settings.copyFormat,
		(value) => {
			saveSetting('copyFormat', value);
			updateCopyButton();
		},
	);
	ui.titlesToggle = makeCheckbox('copy-titles', settings.copyTitles, (checked) => saveSetting('copyTitles', checked));
	const titles = makeLabel('Add each item’s title after a tab (IDs and URLs formats)', ui.titlesToggle, 'Titles');
	ui.copyRow = makeRow(ROW_STYLE, ui.copyButton, ui.formatSelect, titles);
	return ui.copyRow;
}

function createDetailsRow() {
	ui.sortSelect = makeSelect(
		'sort',
		'Order the listed items; details sorts fetch Steam Web API data on demand',
		SORTS,
		settings.sortOrder,
		(value) => {
			saveSetting('sortOrder', value);
			viewDetailsChanged();
		},
	);
	ui.ageSelect = makeSelect(
		'age-filter',
		'Show only items updated within this period (Steam Web API data, fetched on demand)',
		AGE_FILTERS,
		settings.ageFilter,
		(value) => {
			saveSetting('ageFilter', value);
			viewDetailsChanged();
		},
	);
	ui.detailsStatus = makeControl('span', 'details-status');
	ui.detailsStatus.style.cssText = 'color: #8f98a0; font-size: 11px;';
	return makeRow(CENTERED_ROW_STYLE, ui.sortSelect, ui.ageSelect, ui.detailsStatus);
}

function createVersionRow() {
	// Its options are the versions found so far: see updateVersionSelects.
	ui.versionSelect = makeSelect(
		'version',
		'Game version the items should be tagged for, remembered per game',
		{},
		'',
		changeVersion,
	);
	ui.versionModeSelect = makeSelect(
		'version-mode',
		'What to do with items not tagged for the chosen game version',
		VERSION_MODES,
		settings.versionMode,
		changeVersionMode,
	);
	ui.cardInfoToggle = makeCheckbox('card-info', settings.cardInfo, changeCardInfo);
	const cardInfo = makeLabel(
		'Show versions, last update, subscribers and how many of them stayed on every card (Steam Web API data)',
		ui.cardInfoToggle,
		'Card Info',
	);
	return makeRow(CENTERED_ROW_STYLE, ui.versionSelect, ui.versionModeSelect, cardInfo);
}

function createSeenRow() {
	ui.seenSelect = makeSelect(
		'seen-mode',
		'Fade items you already saw, or show only what is new; seen = a second on screen or opened',
		SEEN_MODES,
		settings.seenMode,
		changeSeenMode,
	);
	ui.seenClearButton = makeListButton(
		'seen-clear',
		'Forget every seen item, so everything counts as new again',
		clearSeen,
	);
	return makeRow(CENTERED_ROW_STYLE, ui.seenSelect, ui.seenClearButton);
}

function createCollectRow() {
	ui.collectButton = makeListButton(
		'collect',
		'Append the following pages to this list and include them in listed actions',
		collectPages,
		'flex: 1;',
	);
	ui.collectCountInput = makeControl('input', 'collect-count');
	ui.collectCountInput.type = 'number';
	ui.collectCountInput.min = '1';
	ui.collectCountInput.max = '50';
	ui.collectCountInput.value = settings.collectCount;
	ui.collectCountInput.title = 'How many pages to add per click';
	ui.collectCountInput.style.cssText = SELECT_STYLE + 'width: 3.5em; text-align: center;';
	ui.collectCountInput.addEventListener('change', () => changeCollectCount(ui.collectCountInput.value));
	ui.forgetButton = makeListButton('collect-forget', 'Forget the added pages', forgetCollected, 'padding: 6px 10px;');
	ui.forgetButton.textContent = '✕';
	// Only browse pages and user lists are paged: collections are one page,
	// and an app's workshop front page (/app/<appid>/workshop/) is a set of
	// carousels, not a paged list.
	ui.loadOnScroll = makeCheckbox('load-on-scroll', settings.loadOnScroll, changeLoadOnScroll);
	const scroll = makeLabel('Automatically load one page near the bottom', ui.loadOnScroll, 'Load on scroll');
	const style = `display: ${IS_PAGED_LIST ? 'flex' : 'none'}; flex-direction: column; gap: 4px;`;
	return makeRow(style, makeRow(ROW_STYLE, ui.collectButton, ui.collectCountInput, ui.forgetButton), scroll);
}

function createContent() {
	ui.openButton = makeListButton('open-all', '', openListedItems);
	ui.subscribeAllButton = makeListButton(
		'subscribe-all',
		'Subscribe to every unsubscribed listed item, without their required items',
		subscribeToListedItems,
	);
	ui.content = makeRow(
		'flex-direction: column; gap: 4px;',
		createFilterRow(),
		ui.openButton,
		createReviewStartRow(),
		...createToolButtons(),
		ui.subscribeAllButton,
		createCopyRow(),
		createDetailsRow(),
		createVersionRow(),
		createSeenRow(),
		createCollectRow(),
	);
	return ui.content;
}

// Outside the collapsible content: they are the point of the panel on a
// single item page, and stay visible while the panel is collapsed.
function createItemSubscribeButton() {
	// Steam's inline onclick (SubscribeItem) does the work, including its
	// required-items dialog and the login prompt when logged out.
	ui.itemSubscribeButton = makeButton('item-subscribe', () =>
		document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.click(),
	);
	ui.itemSubscribeButton.style.cssText = LIST_BUTTON_STYLE;
	return ui.itemSubscribeButton;
}

function createItemActiveStatus() {
	ui.itemActiveStatus = makeControl('div', 'item-active-status');
	ui.itemActiveStatus.style.cssText = 'color: #a4d7f5; font-size: 12px; white-space: normal;';
	return ui.itemActiveStatus;
}

function createItemCompareButton() {
	ui.itemCompareButton = makeListButton('item-compare', 'Add this item to the comparison', addDetailsItemToCompare);
	ui.itemCompareButton.style.cssText = LIST_BUTTON_STYLE;
	return ui.itemCompareButton;
}

function createItemPreviewButton() {
	ui.itemPreviewButton = makeListButton('item-preview', 'Preview this item here, without starting a review', () =>
		openCardPreview(ui.itemPreviewButton.item),
	);
	ui.itemPreviewButton.style.cssText = LIST_BUTTON_STYLE;
	return ui.itemPreviewButton;
}

function createItemActions() {
	const item = () => ui.itemRejectButton.item;
	ui.itemRejectButton = makeListButton('item-reject', '', rejectPage);
	ui.itemNoteButton = makeListButton('item-note', '', () => openNoteEditor(item()));
	ui.itemActions = makeRow(ROW_STYLE, ui.itemRejectButton, ui.itemNoteButton);
	ui.itemActions.id = 'hide-subscribed-item-actions';
	return ui.itemActions;
}

// Outside the collapsible content for the same reason.
function createReviewRow() {
	ui.reviewNextButton = makeButton('review-next', () => leavePage());
	const stopButton = makeButton('review-stop', () => saveReview(null));
	stopButton.append(icon('stop'));
	setControlLabel(stopButton, 'Stop the review and forget its remaining items');
	ui.reviewLaterButton = makeButton('review-later', () => leavePage(true));
	setControlLabel(ui.reviewLaterButton, 'Later: move this item to the end of the review');
	ui.reviewRow = makeControl('div', 'review');
	ui.reviewRow.append(ui.reviewNextButton, stopButton, ui.reviewLaterButton);
	return ui.reviewRow;
}

export function createFloatingPanel() {
	ui.panel = makeControl('div', 'container');
	ui.panel.style.cssText = `
		position: fixed;
		z-index: 999999;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 4px;
		padding: 10px 14px;
		background: #1b2838;
		border: 1px solid #66c0f4;
		border-radius: 4px;
		font-family: "Motiva Sans", Arial, sans-serif;
		box-shadow: 0 2px 8px rgba(0,0,0,0.5);
	`;
	const moveButton = makeControl('button', 'move');
	moveButton.type = 'button';
	moveButton.className = 'swh-header-button';
	moveButton.append(icon('move'));
	setControlLabel(moveButton, 'Drag to move the panel, click to send it to the other bottom corner');
	const style = document.createElement('style');
	style.textContent = PANEL_CSS;
	ui.panel.append(
		createHeader(moveButton),
		createItemSubscribeButton(),
		createItemCompareButton(),
		createItemPreviewButton(),
		createItemActions(),
		createItemActiveStatus(),
		...createItemReplacements(),
		...createItemCompatibility(),
		createReviewRow(),
		createContent(),
		createRailPanel(),
		createPreview(),
		createNotInterestedDialog(),
		createReviewSummary(),
		createPasteDialog(),
		createReviewChoice(),
		createCompareDialog(),
		createNotesDialog(),
		createNoteEditor(),
		createHideRulesDialog(),
		createCollectionDialog(),
		createSubscriptionsDialog(),
		createManagerExportDialog(),
		createActiveProfileDialog(),
		createBackupDialog(),
		style,
	);
	document.body.appendChild(ui.panel);
	updateButton();
	updateOpenButton();
	updateReviewButtons();
	updateSubscribeAllButton();
	updateCopyButton();
	updateCollectButtons();
	updateVersionSelects();
	updatePanelLayout();
	// Measures the panel, so it has to be in the document and laid out.
	makeMovable(ui.panel, ui.header, moveButton, closeConfig);
}
