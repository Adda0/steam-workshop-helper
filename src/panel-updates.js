import { activeListStatus } from './active-profile-status.js';
import { backupState, isBackupFailing } from './auto-backup.js';
import { subscribeNotice, subscribeProgress, subscribing } from './bulk-subscribe.js';
import { canCollectPages, canForgetCollected, collectButtonText, collectedPages } from './collect.js';
import { updateCollectedFooter } from './collected-view.js';
import { compareSelection, detailsPageItem } from './compare.js';
import { updateItemCompatibility } from './compatibility-reports.js';
import { COPY_FORMATS } from './copy-formats.js';
import { itemDetails } from './details.js';
import { setControlDisabled, setControlLabel, setText } from './dom.js';
import { hideRules, matchesHideRule } from './hide-rules.js';
import { icon } from './icons.js';
import { itemNotes } from './item-notes.js';
import { knownItems, listedItems } from './listing.js';
import { isRejected, notInterested } from './not-interested.js';
import { IS_DETAILS_PAGE, IS_PAGED_LIST, ITEM_SUBSCRIBE_SELECTOR, IS_USER_LIST, pageAppId } from './page.js';
import { railButtons, ui } from './panel-parts.js';
import { updateItemReplacements } from './replacement-suggestions.js';
import { RIMWORLD_APP_ID } from './replacements.js';
import { review, reviewIndex } from './review-queue.js';
import { seenIds } from './seen.js';
import { AGE_FILTERS, FILTER_MODES, settings, VERSION_MODES } from './settings.js';
import { SORTS } from './sorts.js';
import { isSyncFailing, isSyncOn, syncState } from './sync.js';
import { isLoggedOut } from './steam-requests.js';
import { mySubs } from './subscription-store.js';
import { knownVersions, version } from './versions.js';
import { FIND_VERSIONS } from './view-details.js';

// False on a single item page that holds no list (no required items).
let hasList = true;

export function updateVersionSelects() {
	const entries = [['', 'Any Game Version'], ...knownVersions.map((v) => [v, `For ${v}`])];
	if (version && !knownVersions.includes(version)) entries.push([version, `For ${version}`]);
	if (knownItems.some((item) => !itemDetails.has(item.id))) entries.push([FIND_VERSIONS, 'Find Versions…']);
	const key = JSON.stringify(entries);
	for (const select of [ui.versionSelect, ui.railVersionSelect]) {
		if (!select) continue;
		// Replacing the options would close a drop-down the user has open.
		if (select.dataset.key !== key) {
			select.dataset.key = key;
			select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
		}
		select.value = version;
	}
}

export function setDetailsStatus(text) {
	setText(ui.detailsStatus, text);
	if (ui.railDetailsStatus) setText(ui.railDetailsStatus, text);
	updateRailButtons();
}

export function updatePanelLayout() {
	ui.panel.dataset.panelMode = settings.panelMode;
	ui.panel.style.padding = settings.panelMode === 'rail' ? '6px' : '10px 14px';
	// Without gaps the header's buttons fit the rail's width.
	ui.header.style.gap = settings.panelMode === 'rail' ? '0' : '8px';
	updateHeader();
	ui.rail.style.display = settings.panelMode === 'rail' && hasList ? 'grid' : 'none';
	ui.collapseButton.replaceChildren(icon(settings.panelMode === 'collapsed' ? 'expand' : 'collapse'));
	setControlLabel(ui.collapseButton, settings.panelMode === 'collapsed' ? 'Use wide panel' : 'Collapse panel');
	ui.layoutButton.replaceChildren(icon(settings.panelMode === 'rail' ? 'wide' : 'rail'));
	setControlLabel(ui.layoutButton, settings.panelMode === 'rail' ? 'Use wide panel' : 'Use icon side panel');
	for (const control of [
		ui.itemSubscribeButton,
		ui.itemPreviewButton,
		ui.itemCompareButton,
		...ui.itemActions.children,
	])
		control.classList.toggle('swh-rail-button', settings.panelMode === 'rail');
	updateItemSubscribeButton();
	updateReviewRow();
	updateRailButtons();
}

export function updateRailButtons() {
	if (!ui.rail || !ui.openButton || !ui.copyButton) return;
	ui.sortSelect.value = settings.sortOrder;
	ui.ageSelect.value = settings.ageFilter;
	ui.versionModeSelect.value = settings.versionMode;
	ui.cardInfoToggle.checked = settings.cardInfo;
	ui.rail.style.display = settings.panelMode === 'rail' && hasList ? 'grid' : 'none';
	for (const control of Object.values(railButtons)) {
		const shown = hasList && (IS_PAGED_LIST || control !== railButtons.collectConfig);
		control.style.display = shown ? '' : 'none';
	}
	setControlLabel(railButtons.filter, `${ui.button.textContent} (${ui.status.textContent})`);
	railButtons.filter.style.background = ui.button.style.background;
	setControlLabel(railButtons.filterConfig, `Filter options: ${FILTER_MODES[settings.filterMode].label}`);
	setControlLabel(railButtons.open, ui.openButton.textContent);
	setControlDisabled(railButtons.open, listedItems.length === 0);
	setControlLabel(railButtons.review, ui.reviewButton.textContent);
	setControlDisabled(railButtons.review, listedItems.length === 0);
	setControlLabel(railButtons.resume, review ? ui.resumeButton.textContent : 'No Review to Resume');
	setControlDisabled(railButtons.resume, !review);
	setControlLabel(railButtons.notInterested, ui.notInterestedButton.textContent);
	setControlDisabled(railButtons.notInterested, notInterested.size === 0);
	setControlLabel(railButtons.compare, ui.compareButton.textContent);
	setControlLabel(railButtons.notes, ui.notesButton.textContent);
	setControlLabel(railButtons.hideRules, ui.hideRulesButton.textContent);
	setControlLabel(railButtons.collection, 'Collection tools');
	setControlLabel(railButtons.subscriptions, ui.subsButton.textContent);
	setControlLabel(railButtons.paste, 'Review a pasted list');
	railButtons.collection.style.display = IS_DETAILS_PAGE && knownItems.length > 0 ? '' : 'none';
	setControlLabel(railButtons.subscribe, ui.subscribeAllButton.textContent);
	setControlDisabled(railButtons.subscribe, ui.subscribeAllButton.disabled);
	setControlLabel(railButtons.copy, ui.copyButton.textContent);
	setControlDisabled(railButtons.copy, ui.copyButton.disabled || listedItems.length === 0);
	setControlLabel(railButtons.managerExport, 'Copy for Mod Manager');
	setControlLabel(railButtons.activeProfile, 'Import Active List');
	for (const [control, button] of [
		[railButtons.managerExport, ui.managerExportButton],
		[railButtons.activeProfile, ui.activeProfileButton],
	]) {
		control.style.display = hasList && !button.hidden ? '' : 'none';
		setControlDisabled(control, button.disabled);
	}
	setControlLabel(
		railButtons.copyConfig,
		`Copy options: ${COPY_FORMATS[settings.copyFormat].label}${settings.copyTitles ? ', with titles' : ''}`,
	);
	const viewLabels = [SORTS[settings.sortOrder].label, AGE_FILTERS[settings.ageFilter].label];
	if (version) viewLabels.push(`For ${version} (${VERSION_MODES[settings.versionMode].label})`);
	if (ui.detailsStatus.textContent) viewLabels.push(ui.detailsStatus.textContent);
	setControlLabel(railButtons.viewConfig, `Sort and filter by details: ${viewLabels.join(', ')}`);
	setControlLabel(railButtons.collectConfig, `Page collection: ${ui.collectButton.textContent}`);
}

// A backup or sync that silently stopped is worse than none.
export function updateBackupButton() {
	const now = Date.now();
	const problems = [];
	if (isBackupFailing(settings.autoBackupServer, backupState('server'), now)) problems.push('Uploads Fail');
	if (isSyncOn() && isSyncFailing(syncState(), now)) problems.push('Sync Fails');
	const suffix = problems.length > 0 ? ` (${problems.join(', ')})` : '';
	setText(ui.backupButton, `Back Up & Restore${suffix}`);
	setControlLabel(railButtons.backup, `Back up and restore${suffix}`);
	for (const control of [ui.backupButton, railButtons.backup])
		control.classList.toggle('swh-undo', problems.length > 0);
}

export function updateOpenButton() {
	if (!ui.openButton) return;
	setText(ui.openButton, `Open Listed Items (${listedItems.length})`);
	ui.openButton.style.display = listedItems.length === 0 ? 'none' : '';
	updateRailButtons();
}

export function updateReviewButtons() {
	if (!ui.reviewButton) return;
	setText(ui.reviewButton, `Review One by One (${listedItems.length})`);
	ui.reviewButton.style.display = listedItems.length === 0 ? 'none' : '';
	if (review) setText(ui.resumeButton, `Resume Review (${review.items.length - review.position} Left)`);
	ui.resumeButton.style.display = review ? '' : 'none';
	setText(ui.notInterestedButton, `Not Interested (${notInterested.size})`);
	ui.notInterestedButton.style.display = notInterested.size === 0 ? 'none' : '';
	setText(ui.compareButton, `Compare Selected (${compareSelection.size})`);
	ui.compareButton.style.display = compareSelection.size > 0 ? '' : 'none';
	setText(ui.notesButton, `Notes & Tags (${itemNotes.size})`);
	setText(ui.hideRulesButton, `Hide Rules (${hideRules.length})`);
	setText(ui.subsButton, `Subscriptions (${mySubs?.items.length ?? 0})`);
	ui.collectionButton.style.display = IS_DETAILS_PAGE && knownItems.length > 0 ? '' : 'none';
	updateRailButtons();
}

// Shows the review controls on the items under review; returns whether this
// page is one.
function updateReviewRow() {
	const index = reviewIndex();
	const display = index < 0 ? 'none' : '';
	if (ui.reviewRow.style.display !== display) ui.reviewRow.style.display = display;
	if (index < 0) return false;
	const next = review.items[index + 1];
	const progress = `${index + 1}/${review.items.length}`;
	const state = [settings.panelMode, progress, next?.id].join(':');
	if (ui.reviewRow.dataset.state !== state) {
		ui.reviewRow.dataset.state = state;
		const isRail = settings.panelMode === 'rail';
		for (const control of ui.reviewRow.children) {
			control.classList.toggle('swh-rail-button', isRail);
			control.classList.toggle('swh-review-button', !isRail);
		}
		if (isRail) {
			const count = document.createElement('span');
			count.className = 'swh-rail-count';
			count.textContent = progress;
			ui.reviewNextButton.replaceChildren(icon(next ? 'next' : 'finish'), count);
		} else ui.reviewNextButton.textContent = `${next ? 'Next Item' : 'Finish Review'} (${progress})`;
		setControlLabel(
			ui.reviewNextButton,
			next ? `Done here (${progress}); next: ${next.title || next.id}` : `Finish the review (${progress})`,
		);
		ui.reviewLaterButton.replaceChildren(isRail ? icon('later') : 'Later');
		setControlDisabled(ui.reviewLaterButton, !next);
	}
	return true;
}

export function updateSubscribeAllButton() {
	if (!ui.subscribeAllButton) return;
	const remaining = listedItems.filter((item) => !item.subscribed).length;
	setText(
		ui.subscribeAllButton,
		subscribing ? subscribeProgress : subscribeNotice || `Subscribe to Listed (${remaining})`,
	);
	setControlDisabled(ui.subscribeAllButton, subscribing || remaining === 0);
	ui.subscribeAllButton.style.display = remaining === 0 && !subscribing && !subscribeNotice ? 'none' : '';
	updateRailButtons();
}

export function updateCopyButton() {
	if (!ui.copyButton) return;
	const format = COPY_FORMATS[settings.copyFormat];
	setText(ui.copyButton, `Copy Listed ${format.noun} (${listedItems.length})`);
	ui.formatSelect.value = settings.copyFormat;
	ui.titlesToggle.checked = settings.copyTitles;
	setControlDisabled(ui.titlesToggle, !format.titles);
	ui.copyRow.style.display = listedItems.length === 0 ? 'none' : 'flex';
	updateRailButtons();
}

export function updateStatus(cardCount, subscribedCount, itemCount) {
	if (!ui.status) return;
	const hasItemButton = updateItemSubscribeButton();
	const inReview = updateReviewRow();
	hasList = !(IS_DETAILS_PAGE && cardCount === 0);
	const rimworld =
		pageAppId() === RIMWORLD_APP_ID || knownItems.some((item) => String(item.appid) === RIMWORLD_APP_ID);
	ui.activeProfileButton.hidden = !rimworld;
	ui.managerExportButton.hidden = !rimworld;
	setControlDisabled(ui.managerExportButton, !listedItems.some((item) => String(item.appid) === RIMWORLD_APP_ID));
	const display = hasList || hasItemButton || inReview ? 'flex' : 'none';
	if (ui.panel.style.display !== display) ui.panel.style.display = display;
	updateHeader();
	updateContent();
	let text = itemCount === 0 ? 'no items found' : `${subscribedCount}/${itemCount} subscribed`;
	const rejectedCount = knownItems.filter(isRejected).length;
	if (rejectedCount > 0) text += `, ${rejectedCount} not interested`;
	const ruledCount = knownItems.filter(matchesHideRule).length;
	if (ruledCount > 0) text += `, ${ruledCount} hidden by rules`;
	if (collectedPages > 0) text += ` on ${collectedPages + 1} pages`;
	if (IS_USER_LIST && !mySubs?.fetchedAt) text += '; load Subscriptions first, Steam does not mark them here';
	if (isLoggedOut()) text += ', not logged into Steam';
	setText(ui.status, text);
	const title = hasList ? text : '';
	if (ui.panel.title !== title) ui.panel.title = title;
	setText(ui.railFilterCount, `${subscribedCount}/${itemCount}`);
	updateRailButtons();
}

// Without a list there is nothing to count or collapse, but the header still
// moves the panel.
function updateHeader() {
	const isRail = settings.panelMode === 'rail';
	const statusDisplay = hasList && !isRail ? '' : 'none';
	if (ui.status.style.display !== statusDisplay) ui.status.style.display = statusDisplay;
	const collapseDisplay = hasList || isRail ? '' : 'none';
	if (ui.collapseButton.style.display !== collapseDisplay) ui.collapseButton.style.display = collapseDisplay;
}

function updateContent() {
	const display = settings.panelMode !== 'wide' || !hasList ? 'none' : 'flex';
	if (ui.content.style.display !== display) ui.content.style.display = display;
}

// The actions of the item itself stay outside the collapsible content, in
// wide, collapsed and rail layouts alike.
function updateItemSubscribeButton() {
	const steamButton = document.querySelector(ITEM_SUBSCRIBE_SELECTOR);
	const item = steamButton && detailsPageItem();
	for (const [control, shown] of [
		[ui.itemSubscribeButton, steamButton],
		[ui.itemCompareButton, item],
		[ui.itemPreviewButton, item],
		[ui.itemActions, item],
	]) {
		const display = shown ? '' : 'none';
		if (control.style.display !== display) control.style.display = display;
	}
	if (!steamButton) {
		updateItemReplacements('');
		updateItemCompatibility('');
		setText(ui.itemActiveStatus, '');
		return false;
	}
	const rimworldId = String(item?.appid) === RIMWORLD_APP_ID ? item.id : '';
	updateItemReplacements(rimworldId);
	updateItemCompatibility(rimworldId);
	setText(ui.itemActiveStatus, activeListStatus(rimworldId, steamButton.classList.contains('toggled')));
	const subscribed = steamButton.classList.contains('toggled');
	if (item) updateItemButtons(item, subscribed);
	const text = subscribed ? 'Click to unsubscribe' : 'Click to subscribe';
	const state = `${settings.panelMode}:${subscribed}`;
	if (ui.itemSubscribeButton.dataset.state !== state) {
		ui.itemSubscribeButton.dataset.state = state;
		if (settings.panelMode === 'rail')
			ui.itemSubscribeButton.replaceChildren(icon(subscribed ? 'subscribed' : 'subscribe'));
		else ui.itemSubscribeButton.textContent = subscribed ? '✓ Subscribed' : 'Subscribe';
		ui.itemSubscribeButton.style.background = subscribed ? '#5c7e10' : '#67c1f5';
		setControlLabel(ui.itemSubscribeButton, text);
	}
	return true;
}

function updateItemButtons(item, subscribed) {
	for (const control of [ui.itemPreviewButton, ui.itemRejectButton, ui.itemNoteButton]) control.item = item;
	const rejected = notInterested.has(item.id);
	const noted = itemNotes.has(item.id);
	const picked = compareSelection.has(item.id);
	const state = [settings.panelMode, item.id, rejected, subscribed, noted, picked].join(':');
	if (ui.itemActions.dataset.state === state) return;
	ui.itemActions.dataset.state = state;
	const isRail = settings.panelMode === 'rail';
	for (const control of ui.itemActions.children) control.classList.toggle('swh-review-button', !isRail);
	const draw = (control, iconName, text, label) => {
		control.replaceChildren(isRail ? icon(iconName) : text);
		setControlLabel(control, label);
	};
	draw(
		ui.itemCompareButton,
		'compareAdd',
		picked ? 'In Comparison' : 'Add to Comparison',
		picked ? 'This item is already in the comparison' : 'Add this item to the comparison',
	);
	setControlDisabled(ui.itemCompareButton, picked);
	draw(ui.itemPreviewButton, 'eye', 'Preview', 'Preview this item here, without starting a review');
	draw(
		ui.itemRejectButton,
		rejected ? 'unreject' : 'reject',
		rejected ? 'Undo Not Interested' : 'Not Interested',
		rejected ? 'Undo Not Interested' : 'Not interested: hide this item from every list',
	);
	ui.itemRejectButton.classList.toggle('swh-undo', rejected);
	setControlDisabled(ui.itemRejectButton, subscribed && !rejected);
	draw(
		ui.itemNoteButton,
		'note',
		noted ? 'Edit Note & Tags' : 'Note & Tags',
		noted ? 'Edit this item’s private note and tags' : 'Add a private note or tags to this item',
	);
}

export function updateCollectButtons() {
	if (!ui.collectButton) return;
	const text = collectButtonText();
	const disable = !canCollectPages();
	const forgetDisplay = canForgetCollected() ? '' : 'none';
	setText(ui.collectButton, text);
	setControlDisabled(ui.collectButton, disable);
	ui.forgetButton.style.display = forgetDisplay;
	ui.loadOnScroll.checked = settings.loadOnScroll;
	if (ui.railCollectButton) {
		setText(ui.railCollectButton, text);
		setControlDisabled(ui.railCollectButton, disable);
		ui.railForgetButton.style.display = forgetDisplay;
		ui.railLoadOnScroll.checked = settings.loadOnScroll;
	}
	updateCollectedFooter(text, disable, listedItems.length);
	updateRailButtons();
}

export function updateButton() {
	setText(ui.button, settings.filterEnabled ? 'Show All Items' : FILTER_MODES[settings.filterMode].button);
	ui.button.style.background = settings.filterEnabled ? '#5c7e10' : '#67c1f5';
	if (ui.modeSelect) ui.modeSelect.value = settings.filterMode;
	if (ui.seenSelect) ui.seenSelect.value = settings.seenMode;
	if (ui.seenClearButton) {
		setText(ui.seenClearButton, `Clear Seen (${seenIds.size})`);
		setControlDisabled(ui.seenClearButton, seenIds.size === 0);
	}
	updateRailButtons();
}
