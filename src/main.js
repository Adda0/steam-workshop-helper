import {
	abandonBulkSubscribe,
	subscribeNotice,
	subscribeProgress,
	subscribeToListedItems,
	subscribing,
} from './bulk-subscribe.js';
import { updateCardActions } from './card-actions.js';
import { updateNote } from './card-info.js';
import { findCards, sortCards } from './cards.js';
import {
	collectedPages,
	collecting,
	collectNotice,
	collectPages,
	collectProgress,
	forgetCollected,
	resetCollected,
} from './collect.js';
import { createCollectionDialog, openCollection } from './collection-tools.js';
import { compareSelection, createCompareDialog, openCompare } from './compare.js';
import { COPY_FORMATS } from './copy-formats.js';
import { fetchDetails, itemDetails } from './details.js';
import { setControlDisabled, setControlLabel, setText } from './dom.js';
import { createHideRulesDialog, hideRules, matchesHideRule, openHideRules } from './hide-rules.js';
import { hooks, scheduleApplyFilter } from './hooks.js';
import { icon } from './icons.js';
import { createNoteEditor, createNotesDialog, itemNotes, openNotes } from './item-notes.js';
import { itemView, needsDetails } from './item-view.js';
import { cardItem, collected, knownItems, listedItems, setKnownItems, setListedItems } from './listing.js';
import { log } from './log.js';
import { createNotInterestedDialog, openNotInterested } from './not-interested-dialog.js';
import { isRejected, notInterested } from './not-interested.js';
import { IS_DETAILS_PAGE, IS_PAGED_LIST, ITEM_SUBSCRIBE_SELECTOR, listingKey, pageAppId } from './page.js';
import { makeMovable } from './panel-position.js';
import { createPasteDialog, openPasteList } from './paste-list.js';
import { createPreview, openPreview, updatePreview } from './preview.js';
import { review, reviewIndex, saveReview, syncReview } from './review-queue.js';
import { createReviewChoice, createReviewSummary, leavePage, rejectPage, resumeReview, startReview } from './review.js';
import { changeSeenMode, clearSeen, seenIds, startSeenTracking, watchSeen } from './seen.js';
import { AGE_FILTERS, FILTER_MODES, saveSetting, SEEN_MODES, settings, VERSION_MODES } from './settings.js';
import { sortComparator, SORTS } from './sorts.js';
import { ITEM_URL_PREFIX } from './steam.js';
import { mySubs } from './subscription-store.js';
import { createSubscriptionsDialog, openSubscriptions } from './subscriptions.js';
import { forgetListingApp, knownVersions, selectListingApp, updateKnownVersions, version } from './versions.js';
import {
	allowDetailsRetry,
	changeCardInfo,
	changeVersion,
	changeVersionMode,
	FIND_VERSIONS,
	loadMissingDetails,
	viewDetailsChanged,
} from './view-details.js';

const DIM_OPACITY = '0.3';
let panel = null;
let button = null;
let openButton = null;
let modeSelect = null;
let formatSelect = null;
let copyRow = null;
let copyButton = null;
let titlesToggle = null;
let header = null;
let content = null;
let itemSubscribeButton = null;
// False on a single item page that holds no list (no required items).
let hasList = true;
let status = null;
let collectButton = null;
let forgetButton = null;
let reviewButton = null;
let pasteButton = null;
let resumeButton = null;
let reviewRow = null;
let reviewNextButton = null;
let reviewStopButton = null;
let reviewRejectButton = null;
let reviewLaterButton = null;
let notInterestedButton = null;
let compareButton = null;
let notesButton = null;
let hideRulesButton = null;
let seenSelect = null;
let seenClearButton = null;
let collectionButton = null;
let subsButton = null;
let collectKey = null;
let versionSelect = null;
let versionModeSelect = null;
let railVersionSelect = null;
let cardInfoToggle = null;
let sortSelect = null;
let ageSelect = null;
let detailsStatus = null;
let subscribeAllButton = null;
let rail = null;
let collapseButton = null;
let layoutButton = null;
let configPopover = null;
let configAnchor = null;
let configKind = null;
let railDetailsStatus = null;
let railCollectButton = null;
let railCollectInput = null;
let railForgetButton = null;
let railFilterCount = null;
let collectCountInput = null;
const railButtons = {};

function updateVersionSelects() {
	const entries = [['', 'Any Game Version'], ...knownVersions.map((v) => [v, `For ${v}`])];
	if (version && !knownVersions.includes(version)) entries.push([version, `For ${version}`]);
	if (knownItems.some((item) => !itemDetails.has(item.id))) entries.push([FIND_VERSIONS, 'Find Versions…']);
	const key = JSON.stringify(entries);
	for (const select of [versionSelect, railVersionSelect]) {
		if (!select) continue;
		// Replacing the options would close a drop-down the user has open.
		if (select.dataset.key !== key) {
			select.dataset.key = key;
			select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
		}
		select.value = version;
	}
}

function applyFilter() {
	forgetOtherListing();
	const cards = findCards();
	const appid = pageAppId();
	selectListingApp(appid);
	const known = new Map();
	const cardsById = new Map();

	for (const card of cards) {
		const item = cardItem(card, appid);
		if (item.id) {
			known.set(item.id, item);
			cardsById.set(item.id, card);
		}

		const view = itemView(item);
		const display = view === 'hide' ? 'none' : '';
		const faded = settings.seenMode === 'fade' && seenIds.has(item.id);
		const opacity = view === 'dim' || faded ? DIM_OPACITY : '';
		if (card.style.display !== display) card.style.display = display;
		if (card.style.opacity !== opacity) card.style.opacity = opacity;
		updateNote(card, item);
		updateCardActions(card, item);
		watchSeen(card, item);
	}
	// The page's own state wins: it is live, collected pages are snapshots.
	for (const [id, item] of collected) if (!known.has(id)) known.set(id, item);

	const items = [...known.values()];
	setKnownItems(items, cardsById);
	updateKnownVersions(items);
	updateVersionSelects();
	if (settings.sortOrder !== 'page') {
		items.sort(sortComparator(settings.sortOrder));
		sortCards(items, cardsById);
	}
	const subscribedCount = items.filter((item) => item.subscribed).length;
	setListedItems(items.filter((item) => itemView(item) === 'show'));
	updateOpenButton();
	updateReviewButtons();
	updateSubscribeAllButton();
	updateCopyButton();
	updateCollectButtons();
	updateButton();
	updateStatus(cards.length, subscribedCount, items.length);
	// Items can appear at any time: collected pages, React navigation.
	if (needsDetails()) loadMissingDetails();
	log(`processed ${items.length} items, ${subscribedCount} subscribed`);
	return { cards: cards.length, subscribed: subscribedCount };
}

function forgetOtherListing() {
	const key = listingKey();
	if (key === collectKey) return;
	collectKey = key;
	allowDetailsRetry();
	forgetListingApp();
	resetCollected();
	abandonBulkSubscribe();
}

function changeCollectCount(value) {
	const count = Math.round(Number(value));
	if (count >= 1 && count <= 50) {
		saveSetting('collectCount', count);
	}
	if (collectCountInput) collectCountInput.value = settings.collectCount;
	if (railCollectInput) railCollectInput.value = settings.collectCount;
	updateCollectButtons();
}

function openListedItems() {
	if (listedItems.length === 0) return;
	// Synchronous loop inside the click handler, so the browser's popup
	// blocker sees every window.open as part of the same user gesture.
	for (const { id } of listedItems) window.open(ITEM_URL_PREFIX + id, '_blank');
}

async function copyListedItems() {
	if (listedItems.length === 0) return;
	const format = COPY_FORMATS[settings.copyFormat];
	const skipped = format.skips ? listedItems.filter(format.skips).length : 0;
	const count = listedItems.length - skipped;
	try {
		if (format.details) {
			copyButton.disabled = true;
			copyButton.textContent = 'Fetching Details…';
			updateRailButtons();
			await fetchDetails(listedItems, (text) => {
				copyButton.textContent = text;
				updateRailButtons();
			});
		}
		await navigator.clipboard.writeText(format.text(listedItems, settings.copyTitles));
		// Skipped: steamcmd lines for items whose app ID the page did not show.
		copyButton.textContent = `Copied ${count} ${format.noun}` + (skipped ? `, ${skipped} Skipped` : '');
		updateRailButtons();
	} catch (error) {
		console.error('[HideSubscribed] copying to the clipboard failed:', error);
		copyButton.textContent = 'Copy Failed';
		updateRailButtons();
	} finally {
		copyButton.disabled = false;
		updateRailButtons();
	}
	setTimeout(updateCopyButton, skipped ? 4000 : 1500);
}

function makeRailButton(name, iconName, onClick) {
	const control = document.createElement('button');
	control.type = 'button';
	control.id = `hide-subscribed-rail-${name}`;
	control.className = 'swh-rail-button';
	control.append(icon(iconName));
	control.addEventListener('click', onClick);
	railButtons[name] = control;
	return control;
}

function closeConfig() {
	configPopover?.remove();
	configPopover = null;
	configAnchor?.setAttribute('aria-expanded', 'false');
	configAnchor = null;
	configKind = null;
	railDetailsStatus = null;
	railVersionSelect = null;
	railCollectButton = null;
	railCollectInput = null;
	railForgetButton = null;
}

function configSelect(options, selected, onChange) {
	const select = document.createElement('select');
	select.className = 'swh-config-select';
	for (const [value, { label }] of Object.entries(options)) select.add(new Option(label, value));
	select.value = selected;
	select.addEventListener('change', () => onChange(select.value));
	return select;
}

function configRow(label, control) {
	const row = document.createElement('label');
	row.className = 'swh-config-row';
	const text = document.createElement('span');
	text.textContent = label;
	row.append(text, control);
	return row;
}

function openConfig(anchor, kind) {
	if (configAnchor === anchor && configKind === kind) {
		closeConfig();
		return;
	}
	closeConfig();
	configAnchor = anchor;
	configKind = kind;
	anchor.setAttribute('aria-expanded', 'true');
	configPopover = document.createElement('div');
	configPopover.id = 'hide-subscribed-config';
	configPopover.setAttribute('role', 'dialog');

	const heading = document.createElement('div');
	heading.className = 'swh-config-heading';
	const title = document.createElement('strong');
	const close = document.createElement('button');
	close.type = 'button';
	close.className = 'swh-config-close';
	close.textContent = '×';
	setControlLabel(close, 'Close options');
	close.addEventListener('click', closeConfig);
	heading.append(title, close);
	configPopover.append(heading);

	if (kind === 'filter') {
		title.textContent = 'Filter options';
		configPopover.append(
			configRow(
				'Subscribed items',
				configSelect(FILTER_MODES, settings.filterMode, (value) => {
					saveSetting('filterMode', value);
					updateButton();
					applyFilter();
				}),
			),
			configRow('Seen items', configSelect(SEEN_MODES, settings.seenMode, changeSeenMode)),
		);
	} else if (kind === 'copy') {
		title.textContent = 'Copy options';
		const titles = document.createElement('input');
		titles.type = 'checkbox';
		titles.checked = settings.copyTitles;
		titles.disabled = !COPY_FORMATS[settings.copyFormat].titles;
		titles.addEventListener('change', () => {
			saveSetting('copyTitles', titles.checked);
			updateRailButtons();
		});
		configPopover.append(
			configRow(
				'Format',
				configSelect(COPY_FORMATS, settings.copyFormat, (value) => {
					saveSetting('copyFormat', value);
					titles.disabled = !COPY_FORMATS[settings.copyFormat].titles;
					updateCopyButton();
				}),
			),
			configRow('Include titles', titles),
		);
	} else if (kind === 'view') {
		title.textContent = 'Sort and filter by details';
		railVersionSelect = configSelect({}, '', changeVersion);
		updateVersionSelects();
		const railCardInfo = document.createElement('input');
		railCardInfo.type = 'checkbox';
		railCardInfo.checked = settings.cardInfo;
		railCardInfo.addEventListener('change', () => changeCardInfo(railCardInfo.checked));
		railDetailsStatus = document.createElement('div');
		railDetailsStatus.className = 'swh-config-status';
		railDetailsStatus.textContent = detailsStatus.textContent;
		configPopover.append(
			configRow(
				'Sort order',
				configSelect(SORTS, settings.sortOrder, (value) => {
					saveSetting('sortOrder', value);
					viewDetailsChanged();
				}),
			),
			configRow(
				'Updated',
				configSelect(AGE_FILTERS, settings.ageFilter, (value) => {
					saveSetting('ageFilter', value);
					viewDetailsChanged();
				}),
			),
			configRow('Game version', railVersionSelect),
			configRow('Other versions', configSelect(VERSION_MODES, settings.versionMode, changeVersionMode)),
			configRow('Info on cards', railCardInfo),
			railDetailsStatus,
		);
	} else if (kind === 'pages') {
		title.textContent = 'Collect following pages';
		railCollectInput = document.createElement('input');
		railCollectInput.type = 'number';
		railCollectInput.min = '1';
		railCollectInput.max = '50';
		railCollectInput.value = settings.collectCount;
		railCollectInput.addEventListener('change', () => changeCollectCount(railCollectInput.value));
		railCollectButton = document.createElement('button');
		railCollectButton.type = 'button';
		railCollectButton.className = 'swh-config-action';
		railCollectButton.textContent = collectButton.textContent;
		railCollectButton.addEventListener('click', collectPages);
		railForgetButton = document.createElement('button');
		railForgetButton.type = 'button';
		railForgetButton.className = 'swh-config-action';
		railForgetButton.textContent = 'Forget collected pages';
		railForgetButton.style.display = collectedPages > 0 ? '' : 'none';
		railForgetButton.addEventListener('click', forgetCollected);
		configPopover.append(configRow('Pages per run', railCollectInput), railCollectButton, railForgetButton);
	}

	document.body.append(configPopover);
	const rect = anchor.getBoundingClientRect();
	const { left, right } = panel.getBoundingClientRect();
	// Right of the panel, unless only the left has the room.
	const roomRight = document.documentElement.clientWidth - right - 16;
	const width = Math.min(300, Math.max(left - 16, roomRight));
	configPopover.style.width = `${width}px`;
	configPopover.style.left = `${roomRight >= width ? right + 8 : left - 8 - width}px`;
	configPopover.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - configPopover.offsetHeight - 8))}px`;
}

function setDetailsStatus(text) {
	setText(detailsStatus, text);
	if (railDetailsStatus) setText(railDetailsStatus, text);
	updateRailButtons();
}

function setPanelMode(mode) {
	saveSetting('panelMode', mode);
	closeConfig();
	updatePanelLayout();
}

function updatePanelLayout() {
	panel.dataset.panelMode = settings.panelMode;
	panel.style.padding = settings.panelMode === 'rail' ? '6px' : '10px 14px';
	// Without gaps the header's buttons fit the rail's width.
	header.style.gap = settings.panelMode === 'rail' ? '0' : '8px';
	status.style.display = settings.panelMode === 'rail' ? 'none' : '';
	rail.style.display =
		settings.panelMode === 'rail' && (hasList || itemSubscribeButton.style.display !== 'none') ? 'grid' : 'none';
	collapseButton.replaceChildren(icon(settings.panelMode === 'collapsed' ? 'expand' : 'collapse'));
	setControlLabel(collapseButton, settings.panelMode === 'collapsed' ? 'Use wide panel' : 'Collapse panel');
	layoutButton.replaceChildren(icon(settings.panelMode === 'rail' ? 'wide' : 'rail'));
	setControlLabel(layoutButton, settings.panelMode === 'rail' ? 'Use wide panel' : 'Use icon side panel');
	itemSubscribeButton.classList.toggle('swh-rail-button', settings.panelMode === 'rail');
	updateContent();
	updateItemSubscribeButton();
	updateReviewRow();
	updateRailButtons();
}

function updateRailButtons() {
	if (!rail || !openButton || !copyButton) return;
	sortSelect.value = settings.sortOrder;
	ageSelect.value = settings.ageFilter;
	versionModeSelect.value = settings.versionMode;
	cardInfoToggle.checked = settings.cardInfo;
	rail.style.display =
		settings.panelMode === 'rail' && (hasList || itemSubscribeButton.style.display !== 'none') ? 'grid' : 'none';
	for (const control of Object.values(railButtons)) {
		const shown = hasList && (IS_PAGED_LIST || control !== railButtons.collectConfig);
		control.style.display = shown ? '' : 'none';
	}
	setControlLabel(railButtons.filter, `${button.textContent} (${status.textContent})`);
	railButtons.filter.style.background = button.style.background;
	setControlLabel(railButtons.filterConfig, `Filter options: ${FILTER_MODES[settings.filterMode].label}`);
	setControlLabel(railButtons.open, openButton.textContent);
	setControlDisabled(railButtons.open, listedItems.length === 0);
	setControlLabel(railButtons.review, reviewButton.textContent);
	setControlDisabled(railButtons.review, listedItems.length === 0);
	setControlLabel(railButtons.resume, review ? resumeButton.textContent : 'No Review to Resume');
	setControlDisabled(railButtons.resume, !review);
	setControlLabel(railButtons.notInterested, notInterestedButton.textContent);
	setControlDisabled(railButtons.notInterested, notInterested.size === 0);
	setControlLabel(railButtons.compare, compareButton.textContent);
	setControlDisabled(railButtons.compare, compareSelection.size < 2);
	setControlLabel(railButtons.notes, notesButton.textContent);
	setControlLabel(railButtons.hideRules, hideRulesButton.textContent);
	setControlLabel(railButtons.collection, 'Collection tools');
	setControlLabel(railButtons.subscriptions, subsButton.textContent);
	setControlLabel(railButtons.paste, 'Review a pasted list');
	railButtons.collection.style.display = IS_DETAILS_PAGE && knownItems.length > 0 ? '' : 'none';
	setControlLabel(railButtons.subscribe, subscribeAllButton.textContent);
	setControlDisabled(railButtons.subscribe, subscribeAllButton.disabled);
	setControlLabel(railButtons.copy, copyButton.textContent);
	setControlDisabled(railButtons.copy, copyButton.disabled || listedItems.length === 0);
	setControlLabel(
		railButtons.copyConfig,
		`Copy options: ${COPY_FORMATS[settings.copyFormat].label}${settings.copyTitles ? ', with titles' : ''}`,
	);
	const viewLabels = [SORTS[settings.sortOrder].label, AGE_FILTERS[settings.ageFilter].label];
	if (version) viewLabels.push(`For ${version} (${VERSION_MODES[settings.versionMode].label})`);
	if (detailsStatus.textContent) viewLabels.push(detailsStatus.textContent);
	setControlLabel(railButtons.viewConfig, `Sort and filter by details: ${viewLabels.join(', ')}`);
	setControlLabel(railButtons.collectConfig, `Page collection: ${collectButton.textContent}`);
	if (railCollectButton) setText(railCollectButton, collectButton.textContent);
	if (railForgetButton) railForgetButton.style.display = collectedPages > 0 ? '' : 'none';
}

function createRailPanel() {
	rail = document.createElement('div');
	rail.id = 'hide-subscribed-rail';
	rail.append(
		makeRailButton('filter', 'filter', () => button.click()),
		makeRailButton('filterConfig', 'settings', (event) => openConfig(event.currentTarget, 'filter')),
		makeRailButton('open', 'open', openListedItems),
		makeRailButton('review', 'review', startReview),
		makeRailButton('paste', 'pages', openPasteList),
		makeRailButton('resume', 'resume', resumeReview),
		makeRailButton('notInterested', 'reject', openNotInterested),
		makeRailButton('compare', 'compare', openCompare),
		makeRailButton('notes', 'note', openNotes),
		makeRailButton('hideRules', 'hide', openHideRules),
		makeRailButton('collection', 'pages', openCollection),
		makeRailButton('subscriptions', 'subscribe', openSubscriptions),
		makeRailButton('subscribe', 'subscribe', subscribeToListedItems),
		makeRailButton('copy', 'copy', copyListedItems),
		makeRailButton('copyConfig', 'settings', (event) => openConfig(event.currentTarget, 'copy')),
		makeRailButton('viewConfig', 'sort', (event) => openConfig(event.currentTarget, 'view')),
		makeRailButton('collectConfig', 'pages', (event) => openConfig(event.currentTarget, 'pages')),
	);
	railFilterCount = document.createElement('span');
	railFilterCount.className = 'swh-rail-count';
	railButtons.filter.classList.add('swh-filter-action', 'swh-rail-paired');
	railButtons.filter.append(railFilterCount);
	railButtons.review.classList.add('swh-rail-paired');
	railButtons.resume.classList.add('swh-rail-gear');
	railButtons.copy.classList.add('swh-rail-paired');
	railButtons.filterConfig.classList.add('swh-rail-gear');
	railButtons.copyConfig.classList.add('swh-rail-gear');
	for (const [name, control] of Object.entries(railButtons)) {
		if (!name.endsWith('Config')) continue;
		control.setAttribute('aria-haspopup', 'dialog');
		control.setAttribute('aria-expanded', 'false');
	}
	document.addEventListener('click', (event) => {
		if (!configPopover) return;
		if (configPopover.contains(event.target) || configAnchor?.contains(event.target)) return;
		closeConfig();
	});
	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape' || !configPopover) return;
		const anchor = configAnchor;
		closeConfig();
		anchor?.focus();
	});
}

function updateOpenButton() {
	if (!openButton) return;
	setText(openButton, `Open Listed Items (${listedItems.length})`);
	openButton.style.display = listedItems.length === 0 ? 'none' : '';
	updateRailButtons();
}

function updateReviewButtons() {
	if (!reviewButton) return;
	setText(reviewButton, `Review One by One (${listedItems.length})`);
	reviewButton.style.display = listedItems.length === 0 ? 'none' : '';
	if (review) setText(resumeButton, `Resume Review (${review.items.length - review.position} Left)`);
	resumeButton.style.display = review ? '' : 'none';
	setText(notInterestedButton, `Not Interested (${notInterested.size})`);
	notInterestedButton.style.display = notInterested.size === 0 ? 'none' : '';
	setText(compareButton, `Compare Selected (${compareSelection.size})`);
	compareButton.style.display = compareSelection.size > 0 ? '' : 'none';
	setControlDisabled(compareButton, compareSelection.size < 2);
	setText(notesButton, `Notes & Tags (${itemNotes.size})`);
	setText(hideRulesButton, `Hide Rules (${hideRules.length})`);
	setText(subsButton, `Subscriptions (${mySubs?.items.length ?? 0})`);
	collectionButton.style.display = IS_DETAILS_PAGE && knownItems.length > 0 ? '' : 'none';
	updateRailButtons();
}

// Shows the review controls on the items under review; returns whether this
// page is one.
function updateReviewRow() {
	const index = reviewIndex();
	const display = index < 0 ? 'none' : '';
	if (reviewRow.style.display !== display) reviewRow.style.display = display;
	if (index < 0) return false;
	const item = review.items[index];
	const next = review.items[index + 1];
	const rejected = notInterested.has(item.id);
	const subscribed = Boolean(document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.classList.contains('toggled'));
	const progress = `${index + 1}/${review.items.length}`;
	const state = [settings.panelMode, progress, next?.id, rejected, subscribed].join(':');
	if (reviewRow.dataset.state !== state) {
		reviewRow.dataset.state = state;
		const isRail = settings.panelMode === 'rail';
		for (const control of reviewRow.children) {
			control.classList.toggle('swh-rail-button', isRail);
			control.classList.toggle('swh-review-button', !isRail);
		}
		if (isRail) {
			const count = document.createElement('span');
			count.className = 'swh-rail-count';
			count.textContent = progress;
			reviewNextButton.replaceChildren(icon(next ? 'next' : 'finish'), count);
		} else reviewNextButton.textContent = `${next ? 'Next Item' : 'Finish Review'} (${progress})`;
		setControlLabel(
			reviewNextButton,
			next ? `Done here (${progress}); next: ${next.title || next.id}` : `Finish the review (${progress})`,
		);
		const rejectText = rejected ? 'Undo Not Interested' : 'Not Interested';
		reviewRejectButton.replaceChildren(isRail ? icon('reject') : rejectText);
		setControlLabel(
			reviewRejectButton,
			rejected ? rejectText : 'Not interested: hide this item from every list, and move on',
		);
		setControlDisabled(reviewRejectButton, subscribed && !rejected);
		reviewLaterButton.replaceChildren(isRail ? icon('later') : 'Later');
		setControlDisabled(reviewLaterButton, !next);
	}
	return true;
}

function updateSubscribeAllButton() {
	if (!subscribeAllButton) return;
	const remaining = listedItems.filter((item) => !item.subscribed).length;
	setText(
		subscribeAllButton,
		subscribing ? subscribeProgress : subscribeNotice || `Subscribe to Listed (${remaining})`,
	);
	setControlDisabled(subscribeAllButton, subscribing || remaining === 0);
	subscribeAllButton.style.display = remaining === 0 && !subscribing && !subscribeNotice ? 'none' : '';
	updateRailButtons();
}

function updateCopyButton() {
	if (!copyButton) return;
	const format = COPY_FORMATS[settings.copyFormat];
	setText(copyButton, `Copy Listed ${format.noun} (${listedItems.length})`);
	formatSelect.value = settings.copyFormat;
	titlesToggle.checked = settings.copyTitles;
	setControlDisabled(titlesToggle, !format.titles);
	copyRow.style.display = listedItems.length === 0 ? 'none' : 'flex';
	updateRailButtons();
}

function updateStatus(cardCount, subscribedCount, itemCount) {
	if (!status) return;
	const hasItemButton = updateItemSubscribeButton();
	const inReview = updateReviewRow();
	hasList = !(IS_DETAILS_PAGE && cardCount === 0);
	const display = hasList || hasItemButton || inReview ? 'flex' : 'none';
	if (panel.style.display !== display) panel.style.display = display;
	const headerDisplay = hasList || settings.panelMode === 'rail' ? 'flex' : 'none';
	if (header.style.display !== headerDisplay) header.style.display = headerDisplay;
	updateContent();
	let text = itemCount === 0 ? 'no items found' : `${subscribedCount}/${itemCount} subscribed`;
	const rejectedCount = knownItems.filter(isRejected).length;
	if (rejectedCount > 0) text += `, ${rejectedCount} not interested`;
	const ruledCount = knownItems.filter(matchesHideRule).length;
	if (ruledCount > 0) text += `, ${ruledCount} hidden by rules`;
	if (collectedPages > 0) text += ` on ${collectedPages + 1} pages`;
	setText(status, text);
	if (panel.title !== text) panel.title = text;
	setText(railFilterCount, `${subscribedCount}/${itemCount}`);
	updateRailButtons();
}

function updateContent() {
	const display = settings.panelMode !== 'wide' || !hasList ? 'none' : 'flex';
	if (content.style.display !== display) content.style.display = display;
}

// Mirrors Steam's subscribe button; returns whether the page has one.
function updateItemSubscribeButton() {
	const steamButton = document.querySelector(ITEM_SUBSCRIBE_SELECTOR);
	const display = steamButton ? '' : 'none';
	if (itemSubscribeButton.style.display !== display) itemSubscribeButton.style.display = display;
	if (!steamButton) return false;
	const subscribed = steamButton.classList.contains('toggled');
	const text = subscribed ? 'Click to unsubscribe' : 'Click to subscribe';
	const state = `${settings.panelMode}:${subscribed}`;
	if (itemSubscribeButton.dataset.state !== state) {
		itemSubscribeButton.dataset.state = state;
		if (settings.panelMode === 'rail')
			itemSubscribeButton.replaceChildren(icon(subscribed ? 'subscribed' : 'subscribe'));
		else itemSubscribeButton.textContent = subscribed ? '✓ Subscribed' : 'Subscribe';
		itemSubscribeButton.style.background = subscribed ? '#5c7e10' : '#67c1f5';
		setControlLabel(itemSubscribeButton, text);
	}
	return true;
}

function updateCollectButtons() {
	if (!collectButton) return;
	if (collecting) setText(collectButton, collectProgress);
	else {
		setText(
			collectButton,
			collectNotice || `Add Next ${settings.collectCount} ${settings.collectCount === 1 ? 'Page' : 'Pages'}`,
		);
		forgetButton.style.display = collectedPages > 0 ? '' : 'none';
	}
	if (railCollectButton) setText(railCollectButton, collectButton.textContent);
	if (railForgetButton) railForgetButton.style.display = collectedPages > 0 ? '' : 'none';
	updateRailButtons();
}

function updateButton() {
	setText(button, settings.filterEnabled ? 'Show All Items' : FILTER_MODES[settings.filterMode].button);
	button.style.background = settings.filterEnabled ? '#5c7e10' : '#67c1f5';
	if (modeSelect) modeSelect.value = settings.filterMode;
	if (seenSelect) seenSelect.value = settings.seenMode;
	if (seenClearButton) {
		setText(seenClearButton, `Clear Seen (${seenIds.size})`);
		setControlDisabled(seenClearButton, seenIds.size === 0);
	}
	updateRailButtons();
}

function createFloatingPanel() {
	panel = document.createElement('div');
	panel.id = 'hide-subscribed-container';
	panel.style.cssText = `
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

	button = document.createElement('button');
	button.id = 'hide-subscribed-toggle';
	button.style.cssText = `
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
	updateButton();

	button.addEventListener('click', () => {
		saveSetting('filterEnabled', !settings.filterEnabled);
		updateButton();
		applyFilter();
	});

	const selectStyle = `
            color: #ffffff;
            background: #2a475e;
            border: none;
            border-radius: 2px;
            font-size: 13px;
            cursor: pointer;
        `;

	modeSelect = document.createElement('select');
	modeSelect.id = 'hide-subscribed-filter-mode';
	modeSelect.title = 'What the filter does with subscribed items';
	modeSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(FILTER_MODES)) {
		modeSelect.add(new Option(label, value, false, value === settings.filterMode));
	}
	modeSelect.addEventListener('change', () => {
		saveSetting('filterMode', modeSelect.value);
		updateButton();
		applyFilter();
	});

	const filterRow = document.createElement('div');
	filterRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;
	filterRow.append(button, modeSelect);

	// Makes the "selectors went stale again" failure mode obvious instead of
	// silent: it reads "no items found" or "0/30 subscribed". It sits in the
	// header, so it stays visible while the panel is collapsed.
	status = document.createElement('div');
	status.id = 'hide-subscribed-status';
	status.style.cssText = `
            flex: 1;
            color: #8f98a0;
            font-size: 11px;
        `;

	collapseButton = document.createElement('button');
	collapseButton.id = 'hide-subscribed-collapse';
	collapseButton.type = 'button';
	collapseButton.className = 'swh-header-button';
	collapseButton.addEventListener('click', () =>
		setPanelMode(settings.panelMode === 'collapsed' ? 'wide' : 'collapsed'),
	);

	layoutButton = document.createElement('button');
	layoutButton.id = 'hide-subscribed-layout';
	layoutButton.type = 'button';
	layoutButton.className = 'swh-header-button';
	layoutButton.addEventListener('click', () => setPanelMode(settings.panelMode === 'rail' ? 'wide' : 'rail'));

	const moveButton = document.createElement('button');
	moveButton.id = 'hide-subscribed-move';
	moveButton.type = 'button';
	moveButton.className = 'swh-header-button';
	moveButton.append(icon('move'));
	setControlLabel(moveButton, 'Drag to move the panel, click to send it to the other side');

	header = document.createElement('div');
	header.id = 'hide-subscribed-header';
	header.style.cssText = `
            display: flex;
            align-items: center;
        `;
	header.append(status, moveButton, layoutButton, collapseButton);

	const listButtonStyle = `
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

	openButton = document.createElement('button');
	openButton.id = 'hide-subscribed-open-all';
	openButton.style.cssText = listButtonStyle;
	openButton.addEventListener('click', openListedItems);
	updateOpenButton();
	reviewButton = document.createElement('button');
	reviewButton.id = 'hide-subscribed-review-start';
	reviewButton.title =
		'Go through the listed items one at a time in a light preview; asks first if a review is unfinished';
	reviewButton.style.cssText = listButtonStyle + 'flex: 1;';
	reviewButton.addEventListener('click', startReview);
	resumeButton = document.createElement('button');
	resumeButton.id = 'hide-subscribed-review-resume';
	resumeButton.title = 'Continue the unfinished review where you left it';
	resumeButton.style.cssText = listButtonStyle;
	resumeButton.addEventListener('click', resumeReview);
	pasteButton = document.createElement('button');
	pasteButton.id = 'hide-subscribed-paste';
	pasteButton.textContent = 'List';
	pasteButton.title = 'Review a pasted list of item IDs or URLs, or every item of a collection';
	pasteButton.style.cssText = listButtonStyle;
	pasteButton.addEventListener('click', openPasteList);
	subsButton = document.createElement('button');
	subsButton.id = 'hide-subscribed-subscriptions';
	subsButton.title = 'Your subscribed items: load them from Steam and manage them';
	subsButton.style.cssText = listButtonStyle;
	subsButton.addEventListener('click', openSubscriptions);
	const reviewStartRow = document.createElement('div');
	reviewStartRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;
	reviewStartRow.append(reviewButton, resumeButton, pasteButton);
	notInterestedButton = document.createElement('button');
	notInterestedButton.id = 'hide-subscribed-not-interested';
	notInterestedButton.title = 'Show the items hidden as not interesting, and restore them';
	notInterestedButton.style.cssText = listButtonStyle;
	notInterestedButton.addEventListener('click', openNotInterested);
	compareButton = document.createElement('button');
	compareButton.id = 'hide-subscribed-compare';
	compareButton.title = 'Show the items picked on cards side by side: update, size, subscribers and ratios';
	compareButton.style.cssText = listButtonStyle;
	compareButton.addEventListener('click', openCompare);
	notesButton = document.createElement('button');
	notesButton.id = 'hide-subscribed-notes';
	notesButton.title = 'Your private notes and tags, with JSON export and import';
	notesButton.style.cssText = listButtonStyle;
	notesButton.addEventListener('click', openNotes);
	hideRulesButton = document.createElement('button');
	hideRulesButton.id = 'hide-subscribed-hide-rules';
	hideRulesButton.title = 'Hide items for good by title or description keyword, or by author';
	hideRulesButton.style.cssText = listButtonStyle;
	hideRulesButton.addEventListener('click', openHideRules);
	collectionButton = document.createElement('button');
	collectionButton.id = 'hide-subscribed-collection';
	collectionButton.title = 'Collection tools: what you have, and the size of what you are missing';
	collectionButton.style.cssText = listButtonStyle;
	collectionButton.addEventListener('click', openCollection);
	updateReviewButtons();
	subscribeAllButton = document.createElement('button');
	subscribeAllButton.id = 'hide-subscribed-subscribe-all';
	subscribeAllButton.title = 'Subscribe to every unsubscribed listed item, without their required items';
	subscribeAllButton.style.cssText = listButtonStyle;
	subscribeAllButton.addEventListener('click', subscribeToListedItems);

	copyRow = document.createElement('div');
	copyRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;

	copyButton = document.createElement('button');
	copyButton.id = 'hide-subscribed-copy-all';
	copyButton.style.cssText = listButtonStyle + 'flex: 1;';
	copyButton.addEventListener('click', copyListedItems);

	formatSelect = document.createElement('select');
	formatSelect.id = 'hide-subscribed-copy-format';
	formatSelect.title = 'What to copy for each listed item';
	formatSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(COPY_FORMATS)) {
		formatSelect.add(new Option(label, value, false, value === settings.copyFormat));
	}
	formatSelect.addEventListener('change', () => {
		saveSetting('copyFormat', formatSelect.value);
		updateCopyButton();
	});

	titlesToggle = document.createElement('input');
	titlesToggle.type = 'checkbox';
	titlesToggle.id = 'hide-subscribed-copy-titles';
	titlesToggle.checked = settings.copyTitles;
	titlesToggle.addEventListener('change', () => {
		saveSetting('copyTitles', titlesToggle.checked);
	});
	const titlesLabel = document.createElement('label');
	titlesLabel.title = 'Add each item’s title after a tab (IDs and URLs formats)';
	titlesLabel.style.cssText = `
            display: flex;
            align-items: center;
            color: #c6d4df;
            font-size: 12px;
            cursor: pointer;
        `;
	titlesLabel.append(titlesToggle, 'Titles');

	copyRow.appendChild(copyButton);
	copyRow.appendChild(formatSelect);
	copyRow.appendChild(titlesLabel);
	updateCopyButton();

	// Only browse pages and user lists are paged: collections are one page,
	// and an app's workshop front page (/app/<appid>/workshop/) is a set of
	// carousels, not a paged list.
	const collectRow = document.createElement('div');
	collectRow.style.cssText = `
            display: ${IS_PAGED_LIST ? 'flex' : 'none'};
            gap: 4px;
        `;

	collectButton = document.createElement('button');
	collectButton.id = 'hide-subscribed-collect';
	collectButton.title = 'Load the following pages of this list in the background, so open and copy cover them too';
	collectButton.style.cssText = listButtonStyle + 'flex: 1;';
	collectButton.addEventListener('click', collectPages);

	collectCountInput = document.createElement('input');
	collectCountInput.id = 'hide-subscribed-collect-count';
	collectCountInput.type = 'number';
	collectCountInput.min = '1';
	collectCountInput.max = '50';
	collectCountInput.value = settings.collectCount;
	collectCountInput.title = 'How many pages to add per click';
	collectCountInput.style.cssText = selectStyle + 'width: 3.5em; text-align: center;';
	collectCountInput.addEventListener('change', () => changeCollectCount(collectCountInput.value));

	forgetButton = document.createElement('button');
	forgetButton.id = 'hide-subscribed-collect-forget';
	forgetButton.textContent = '✕';
	forgetButton.title = 'Forget the added pages';
	forgetButton.style.cssText = listButtonStyle + 'padding: 6px 10px;';
	forgetButton.addEventListener('click', forgetCollected);

	collectRow.append(collectButton, collectCountInput, forgetButton);
	updateCollectButtons();

	const detailsRow = document.createElement('div');
	detailsRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;

	sortSelect = document.createElement('select');
	sortSelect.id = 'hide-subscribed-sort';
	sortSelect.title = 'Order the listed items; details sorts fetch Steam Web API data on demand';
	sortSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(SORTS)) {
		sortSelect.add(new Option(label, value, false, value === settings.sortOrder));
	}
	sortSelect.addEventListener('change', () => {
		saveSetting('sortOrder', sortSelect.value);
		viewDetailsChanged();
	});

	ageSelect = document.createElement('select');
	ageSelect.id = 'hide-subscribed-age-filter';
	ageSelect.title = 'Show only items updated within this period (Steam Web API data, fetched on demand)';
	ageSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(AGE_FILTERS)) {
		ageSelect.add(new Option(label, value, false, value === settings.ageFilter));
	}
	ageSelect.addEventListener('change', () => {
		saveSetting('ageFilter', ageSelect.value);
		viewDetailsChanged();
	});

	detailsStatus = document.createElement('span');
	detailsStatus.id = 'hide-subscribed-details-status';
	detailsStatus.style.cssText = `
            color: #8f98a0;
            font-size: 11px;
        `;

	detailsRow.append(sortSelect, ageSelect, detailsStatus);

	const versionRow = document.createElement('div');
	versionRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;

	versionSelect = document.createElement('select');
	versionSelect.id = 'hide-subscribed-version';
	versionSelect.title = 'Game version the items should be tagged for, remembered per game';
	versionSelect.style.cssText = selectStyle;
	versionSelect.addEventListener('change', () => changeVersion(versionSelect.value));
	updateVersionSelects();

	versionModeSelect = document.createElement('select');
	versionModeSelect.id = 'hide-subscribed-version-mode';
	versionModeSelect.title = 'What to do with items not tagged for the chosen game version';
	versionModeSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(VERSION_MODES)) {
		versionModeSelect.add(new Option(label, value, false, value === settings.versionMode));
	}
	versionModeSelect.addEventListener('change', () => changeVersionMode(versionModeSelect.value));

	cardInfoToggle = document.createElement('input');
	cardInfoToggle.type = 'checkbox';
	cardInfoToggle.id = 'hide-subscribed-card-info';
	cardInfoToggle.addEventListener('change', () => changeCardInfo(cardInfoToggle.checked));
	const cardInfoLabel = document.createElement('label');
	cardInfoLabel.title =
		'Show versions, last update, subscribers and how many of them stayed on every card (Steam Web API data)';
	cardInfoLabel.style.cssText = titlesLabel.style.cssText;
	cardInfoLabel.append(cardInfoToggle, 'Card Info');

	versionRow.append(versionSelect, versionModeSelect, cardInfoLabel);

	seenSelect = document.createElement('select');
	seenSelect.id = 'hide-subscribed-seen-mode';
	seenSelect.title = 'Fade items you already saw, or show only what is new; seen = a second on screen or opened';
	seenSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(SEEN_MODES)) {
		seenSelect.add(new Option(label, value, false, value === settings.seenMode));
	}
	seenSelect.addEventListener('change', () => changeSeenMode(seenSelect.value));
	seenClearButton = document.createElement('button');
	seenClearButton.id = 'hide-subscribed-seen-clear';
	seenClearButton.title = 'Forget every seen item, so everything counts as new again';
	seenClearButton.style.cssText = listButtonStyle;
	seenClearButton.addEventListener('click', clearSeen);
	const seenRow = document.createElement('div');
	seenRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;
	seenRow.append(seenSelect, seenClearButton);

	content = document.createElement('div');
	content.style.cssText = `
            flex-direction: column;
            gap: 4px;
        `;
	content.append(
		filterRow,
		openButton,
		reviewStartRow,
		notInterestedButton,
		compareButton,
		notesButton,
		hideRulesButton,
		subsButton,
		collectionButton,
		subscribeAllButton,
		copyRow,
		detailsRow,
		versionRow,
		seenRow,
		collectRow,
	);

	// Outside the collapsible content: it is the point of the panel on a
	// single item page, and stays visible while the panel is collapsed.
	itemSubscribeButton = document.createElement('button');
	itemSubscribeButton.id = 'hide-subscribed-item-subscribe';
	itemSubscribeButton.type = 'button';
	itemSubscribeButton.style.cssText = listButtonStyle;
	// Steam's inline onclick (SubscribeItem) does the work, including its
	// required-items dialog and the login prompt when logged out.
	itemSubscribeButton.addEventListener('click', () => document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.click());

	// Outside the collapsible content for the same reason.
	reviewRow = document.createElement('div');
	reviewRow.id = 'hide-subscribed-review';
	reviewNextButton = document.createElement('button');
	reviewNextButton.id = 'hide-subscribed-review-next';
	reviewNextButton.type = 'button';
	reviewNextButton.addEventListener('click', () => leavePage());
	reviewStopButton = document.createElement('button');
	reviewStopButton.id = 'hide-subscribed-review-stop';
	reviewStopButton.type = 'button';
	reviewStopButton.append(icon('stop'));
	setControlLabel(reviewStopButton, 'Stop the review and forget its remaining items');
	reviewStopButton.addEventListener('click', () => saveReview(null));
	reviewRejectButton = document.createElement('button');
	reviewRejectButton.id = 'hide-subscribed-review-reject';
	reviewRejectButton.type = 'button';
	reviewRejectButton.addEventListener('click', rejectPage);
	reviewLaterButton = document.createElement('button');
	reviewLaterButton.id = 'hide-subscribed-review-later';
	reviewLaterButton.type = 'button';
	setControlLabel(reviewLaterButton, 'Later: move this item to the end of the review');
	reviewLaterButton.addEventListener('click', () => leavePage(true));
	reviewRow.append(reviewNextButton, reviewStopButton, reviewRejectButton, reviewLaterButton);
	createRailPanel();
	const style = document.createElement('style');
	style.textContent = `
			#hide-subscribed-container {
				box-sizing: border-box;
				max-height: calc(100vh - 40px);
				overflow-y: auto;
				scrollbar-width: thin;
			}
			#hide-subscribed-rail {
				grid-template-columns: 42px 24px;
				gap: 4px;
			}
			#hide-subscribed-container .swh-rail-count {
				font-size: 9px;
				font-weight: normal;
				font-variant-numeric: tabular-nums;
				line-height: 10px;
				letter-spacing: -0.2px;
				white-space: nowrap;
				pointer-events: none;
			}
			#hide-subscribed-container .swh-icon {
				width: 20px;
				height: 20px;
				display: block;
				fill: none;
				stroke: currentColor;
				stroke-width: 1.8;
				stroke-linecap: round;
				stroke-linejoin: round;
				pointer-events: none;
			}
			#hide-subscribed-container .swh-header-button {
				width: 24px;
				height: 24px;
				padding: 2px;
				color: #c6d4df;
				background: none;
				border: none;
				border-radius: 2px;
				cursor: pointer;
			}
			#hide-subscribed-container #hide-subscribed-move {
				cursor: move;
			}
			#hide-subscribed-container[data-panel-mode="rail"] .swh-header-button {
				width: 23px;
				padding: 2px 1px;
			}
			#hide-subscribed-container .swh-rail-button {
				box-sizing: border-box;
				width: 100%;
				height: 34px;
				display: grid;
				place-items: center;
				padding: 6px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				cursor: pointer;
			}
			#hide-subscribed-rail > .swh-rail-button {
				grid-column: 1 / -1;
			}
			#hide-subscribed-rail > .swh-rail-paired {
				grid-column: 1;
			}
			#hide-subscribed-rail > .swh-filter-action {
				grid-template-rows: 16px 10px;
				padding: 4px 0;
			}
			#hide-subscribed-rail > .swh-filter-action .swh-icon {
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-rail > .swh-rail-gear {
				grid-column: 2;
				padding: 4px;
			}
			#hide-subscribed-rail > .swh-rail-gear .swh-icon {
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-review {
				display: grid;
				grid-template-columns: 1fr auto;
				gap: 4px;
			}
			#hide-subscribed-container[data-panel-mode="rail"] #hide-subscribed-review {
				grid-template-columns: 42px 24px;
			}
			#hide-subscribed-review-stop {
				justify-items: center;
			}
			#hide-subscribed-review .swh-icon {
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-review > .swh-rail-button {
				padding: 4px 0;
			}
			#hide-subscribed-container .swh-review-button {
				padding: 6px 10px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				font-size: 13px;
				font-weight: bold;
				white-space: nowrap;
				cursor: pointer;
			}
			#hide-subscribed-container .swh-review-button:disabled {
				opacity: 0.5;
				cursor: default;
			}
			#hide-subscribed-container .swh-dialog {
				box-sizing: border-box;
				width: min(860px, calc(100vw - 32px));
				max-width: none;
				height: min(900px, calc(100vh - 32px));
				max-height: none;
				padding: 14px;
				color: #c6d4df;
				background: #1b2838;
				border: 1px solid #66c0f4;
				border-radius: 4px;
				font-size: 14px;
				line-height: 1.45;
			}
			#hide-subscribed-container #hide-subscribed-review-choice {
				width: min(420px, calc(100vw - 32px));
				height: fit-content;
			}
			#hide-subscribed-container .swh-dialog[open] {
				display: flex;
				flex-direction: column;
				gap: 10px;
			}
			#hide-subscribed-container .swh-dialog::backdrop {
				background: rgba(0,0,0,0.65);
			}
			#hide-subscribed-container .swh-dialog-row {
				display: flex;
				align-items: center;
				flex-wrap: wrap;
				gap: 6px;
			}
			#hide-subscribed-container .swh-dialog-title {
				flex: 1;
				color: #fff;
				font-size: 18px;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-next {
				margin-left: auto;
			}
			#hide-subscribed-container .swh-dialog-body {
				flex: 1;
				min-height: 0;
				overflow-y: auto;
				overscroll-behavior: contain;
				scrollbar-width: thin;
			}
			#hide-subscribed-container #hide-subscribed-not-interested-list {
				width: min(560px, calc(100vw - 32px));
				height: fit-content;
				max-height: calc(100vh - 32px);
			}
			#hide-subscribed-container .swh-list-row {
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 12px;
				padding: 4px 8px 4px 0;
			}
			#hide-subscribed-container .swh-list-row a {
				color: #67c1f5;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-image {
				display: block;
				max-width: 100%;
				max-height: 360px;
				margin: 0 auto 10px;
			}
			#hide-subscribed-preview-required {
				margin: 0 0 10px;
				padding: 8px 10px;
				color: #ffd173;
				background: #20303f;
				border-left: 3px solid #e3b566;
				font-size: 13px;
			}
			#hide-subscribed-preview-required a {
				color: #67c1f5;
				text-decoration: underline;
			}
			#hide-subscribed-preview-screenshots {
				align-self: center;
				color: #8f98a0;
				background: none;
				border: none;
				font-size: 12px;
				text-decoration: underline;
				cursor: pointer;
			}
			#hide-subscribed-preview-screenshots:hover {
				color: #67c1f5;
			}
			#hide-subscribed-preview-shots {
				display: flex;
				flex-wrap: wrap;
				justify-content: center;
				gap: 6px;
				margin-bottom: 10px;
			}
			#hide-subscribed-preview-shots img {
				width: 96px;
				height: 96px;
				object-fit: cover;
				border: 2px solid transparent;
				border-radius: 3px;
				cursor: pointer;
			}
			#hide-subscribed-preview-shots img.swh-shot-active {
				border-color: #67c1f5;
			}
			#hide-subscribed-preview-meta {
				margin-bottom: 10px;
				color: #8f98a0;
				font-size: 12px;
			}
			#hide-subscribed-preview-description {
				white-space: pre-wrap;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-description img {
				max-width: 100%;
			}
			#hide-subscribed-preview-description a {
				color: #67c1f5;
				text-decoration: underline;
			}
			#hide-subscribed-preview-description :is(h3, h4, h5) {
				margin: 10px 0 4px;
				color: #67c1f5;
				font-weight: bold;
			}
			#hide-subscribed-preview-description h3 {
				font-size: 18px;
			}
			#hide-subscribed-preview-description h4 {
				font-size: 16px;
			}
			#hide-subscribed-preview-description h5 {
				font-size: 14px;
			}
			#hide-subscribed-preview-description :is(ul, ol) {
				margin: 4px 0;
				padding-left: 24px;
				white-space: normal;
			}
			#hide-subscribed-preview-description ul {
				list-style: disc;
			}
			#hide-subscribed-preview-description ol {
				list-style: decimal;
			}
			#hide-subscribed-preview-description li {
				white-space: pre-wrap;
			}
			#hide-subscribed-preview-description table {
				border-collapse: collapse;
				white-space: normal;
			}
			#hide-subscribed-preview-description :is(th, td) {
				padding: 4px 8px;
				border: 1px solid #4d6b80;
			}
			#hide-subscribed-preview-description :is(blockquote, pre) {
				margin: 6px 0;
				padding: 8px;
				background: #14202c;
				white-space: pre-wrap;
			}
			#hide-subscribed-preview-description .swh-spoiler:not(:hover) {
				color: #000;
				background: #000;
			}
			#hide-subscribed-container .swh-rail-button:disabled {
				opacity: 0.4;
				cursor: default;
			}
			#hide-subscribed-container .swh-rail-button:hover:not(:disabled),
			#hide-subscribed-container .swh-rail-button[aria-expanded="true"],
			#hide-subscribed-container .swh-header-button:hover {
				color: #1b2838;
				background: #67c1f5 !important;
			}
			#hide-subscribed-container button:focus-visible,
			#hide-subscribed-config button:focus-visible,
			#hide-subscribed-config select:focus-visible,
			#hide-subscribed-config input:focus-visible {
				outline: 2px solid #67c1f5;
				outline-offset: 1px;
			}
			#hide-subscribed-config {
				box-sizing: border-box;
				position: fixed;
				z-index: 1000000;
				display: flex;
				flex-direction: column;
				gap: 10px;
				max-height: calc(100vh - 16px);
				overflow-y: auto;
				padding: 12px;
				color: #c6d4df;
				background: #1b2838;
				border: 1px solid #66c0f4;
				border-radius: 4px;
				box-shadow: 0 2px 12px rgba(0,0,0,0.65);
				font-family: "Motiva Sans", Arial, sans-serif;
				font-size: 13px;
			}
			#hide-subscribed-config .swh-config-heading,
			#hide-subscribed-config .swh-config-row {
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 12px;
			}
			#hide-subscribed-config .swh-config-close {
				padding: 0 4px;
				color: #c6d4df;
				background: none;
				border: none;
				font-size: 20px;
				cursor: pointer;
			}
			#hide-subscribed-config .swh-config-select,
			#hide-subscribed-config input[type="number"] {
				max-width: 175px;
				padding: 5px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
			}
			#hide-subscribed-config .swh-config-action {
				padding: 7px 10px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				cursor: pointer;
			}
			#hide-subscribed-config .swh-config-status {
				color: #8f98a0;
				font-size: 11px;
			}
			.swh-note {
				padding: 4px 10px;
				font-family: "Motiva Sans", Arial, sans-serif;
				font-size: 11px;
				line-height: 15px;
			}
			.workshopItem > .swh-note {
				padding: 2px 0;
			}
			.collectionItemDetails > .swh-note {
				padding: 2px 0;
			}
			.swh-note-info > span {
				white-space: nowrap;
			}
			.swh-note-info {
				color: #8f98a0;
			}
			.swh-note-badge {
				width: fit-content;
				padding: 0 6px;
				color: #1b2838;
				background: #e5b143;
				border-radius: 2px;
				font-weight: bold;
			}
			.swh-card-actions {
				position: absolute;
				top: 4px;
				right: 4px;
				z-index: 6;
				display: flex;
				gap: 4px;
				opacity: 0;
			}
			*:hover > .swh-card-actions,
			.swh-card-actions:focus-within {
				opacity: 1;
			}
			.swh-card-action {
				width: 24px;
				height: 24px;
				padding: 3px;
				color: #ffffff;
				background: rgba(27, 40, 56, 0.92);
				border: 1px solid #66c0f4;
				border-radius: 3px;
				cursor: pointer;
			}
			.swh-card-action:hover:not(:disabled) {
				color: #1b2838;
				background: #67c1f5;
			}
			.swh-card-action:disabled {
				opacity: 0.4;
				cursor: default;
			}
			.swh-card-actions:has(.swh-active) {
				opacity: 1;
			}
			.swh-card-action.swh-active {
				color: #1b2838;
				background: #e5b143;
			}
			#hide-subscribed-container .swh-compare-table {
				border-collapse: collapse;
				font-size: 12px;
			}
			#hide-subscribed-container .swh-compare-table th,
			#hide-subscribed-container .swh-compare-table td {
				padding: 4px 8px;
				text-align: left;
				vertical-align: top;
				border-bottom: 1px solid #2a475e;
			}
			#hide-subscribed-container .swh-compare-table td {
				color: #c6d4df;
			}
			#hide-subscribed-container .swh-note-input {
				box-sizing: border-box;
				width: 100%;
				padding: 6px;
				color: #c6d4df;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				font-family: inherit;
				font-size: 13px;
				resize: vertical;
			}
			.swh-card-action .swh-icon {
				width: 16px;
				height: 16px;
				display: block;
				fill: none;
				stroke: currentColor;
				stroke-width: 1.8;
				stroke-linecap: round;
				stroke-linejoin: round;
				pointer-events: none;
			}
		`;

	panel.append(
		header,
		itemSubscribeButton,
		reviewRow,
		content,
		rail,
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
		style,
	);
	document.body.appendChild(panel);
	updatePanelLayout();
	makeMovable(panel, header, moveButton, closeConfig);
}

function init() {
	createFloatingPanel();
	startSeenTracking();
	applyFilter();
	document.addEventListener('visibilitychange', () => {
		if (!document.hidden) syncReview();
	});

	const observer = new MutationObserver((mutations) => {
		// Ignore our own panel updates, otherwise the status text feeds the
		// observer back into another pass.
		if (mutations.every((m) => (panel && panel.contains(m.target)) || configPopover?.contains(m.target))) return;
		scheduleApplyFilter();
	});
	// Subscribing from a collection page only toggles a class on the item's
	// button, so class changes have to trigger a pass as well.
	observer.observe(document.body, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['class'],
	});

	log('script initialized');
}

Object.assign(hooks, {
	applyFilter,
	openPreview,
	updatePreview,
	updateReviewButtons,
	updateSubscribeAllButton,
	updateCollectButtons,
	updateVersionSelects,
	setDetailsStatus,
});

if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', init);
} else {
	init();
}
