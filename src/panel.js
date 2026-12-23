import { subscribeToListedItems } from './bulk-subscribe.js';
import { collectPages, forgetCollected } from './collect.js';
import { createCollectionDialog, openCollection } from './collection-tools.js';
import { createCompareDialog, openCompare } from './compare.js';
import { COPY_FORMATS } from './copy-formats.js';
import { setControlLabel } from './dom.js';
import { applyFilter } from './filter-pass.js';
import { createHideRulesDialog, openHideRules } from './hide-rules.js';
import { icon } from './icons.js';
import { createNoteEditor, createNotesDialog, openNotes } from './item-notes.js';
import { changeCollectCount, copyListedItems, openListedItems } from './list-actions.js';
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
	updateVersionSelects,
} from './panel-updates.js';
import { createPasteDialog, openPasteList } from './paste-list.js';
import { createPreview } from './preview.js';
import { closeConfig, createRailPanel } from './rail.js';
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

export function createFloatingPanel() {
	ui.panel = document.createElement('div');
	ui.panel.id = 'hide-subscribed-container';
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

	ui.button = document.createElement('button');
	ui.button.id = 'hide-subscribed-toggle';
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
	updateButton();

	ui.button.addEventListener('click', () => {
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

	ui.modeSelect = document.createElement('select');
	ui.modeSelect.id = 'hide-subscribed-filter-mode';
	ui.modeSelect.title = 'What the filter does with subscribed items';
	ui.modeSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(FILTER_MODES)) {
		ui.modeSelect.add(new Option(label, value, false, value === settings.filterMode));
	}
	ui.modeSelect.addEventListener('change', () => {
		saveSetting('filterMode', ui.modeSelect.value);
		updateButton();
		applyFilter();
	});

	const filterRow = document.createElement('div');
	filterRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;
	filterRow.append(ui.button, ui.modeSelect);

	// Makes the "selectors went stale again" failure mode obvious instead of
	// silent: it reads "no items found" or "0/30 subscribed". It sits in the
	// header, so it stays visible while the panel is collapsed.
	ui.status = document.createElement('div');
	ui.status.id = 'hide-subscribed-status';
	ui.status.style.cssText = `
            flex: 1;
            color: #8f98a0;
            font-size: 11px;
        `;

	ui.collapseButton = document.createElement('button');
	ui.collapseButton.id = 'hide-subscribed-collapse';
	ui.collapseButton.type = 'button';
	ui.collapseButton.className = 'swh-header-button';
	ui.collapseButton.addEventListener('click', () =>
		setPanelMode(settings.panelMode === 'collapsed' ? 'wide' : 'collapsed'),
	);

	ui.layoutButton = document.createElement('button');
	ui.layoutButton.id = 'hide-subscribed-layout';
	ui.layoutButton.type = 'button';
	ui.layoutButton.className = 'swh-header-button';
	ui.layoutButton.addEventListener('click', () => setPanelMode(settings.panelMode === 'rail' ? 'wide' : 'rail'));

	const moveButton = document.createElement('button');
	moveButton.id = 'hide-subscribed-move';
	moveButton.type = 'button';
	moveButton.className = 'swh-header-button';
	moveButton.append(icon('move'));
	setControlLabel(moveButton, 'Drag to move the panel, click to send it to the other side');

	ui.header = document.createElement('div');
	ui.header.id = 'hide-subscribed-header';
	ui.header.style.cssText = `
            display: flex;
            align-items: center;
        `;
	ui.header.append(ui.status, moveButton, ui.layoutButton, ui.collapseButton);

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

	ui.openButton = document.createElement('button');
	ui.openButton.id = 'hide-subscribed-open-all';
	ui.openButton.style.cssText = listButtonStyle;
	ui.openButton.addEventListener('click', openListedItems);
	updateOpenButton();
	ui.reviewButton = document.createElement('button');
	ui.reviewButton.id = 'hide-subscribed-review-start';
	ui.reviewButton.title =
		'Go through the listed items one at a time in a light preview; asks first if a review is unfinished';
	ui.reviewButton.style.cssText = listButtonStyle + 'flex: 1;';
	ui.reviewButton.addEventListener('click', startReview);
	ui.resumeButton = document.createElement('button');
	ui.resumeButton.id = 'hide-subscribed-review-resume';
	ui.resumeButton.title = 'Continue the unfinished review where you left it';
	ui.resumeButton.style.cssText = listButtonStyle;
	ui.resumeButton.addEventListener('click', resumeReview);
	ui.pasteButton = document.createElement('button');
	ui.pasteButton.id = 'hide-subscribed-paste';
	ui.pasteButton.textContent = 'List';
	ui.pasteButton.title = 'Review a pasted list of item IDs or URLs, or every item of a collection';
	ui.pasteButton.style.cssText = listButtonStyle;
	ui.pasteButton.addEventListener('click', openPasteList);
	ui.subsButton = document.createElement('button');
	ui.subsButton.id = 'hide-subscribed-subscriptions';
	ui.subsButton.title = 'Your subscribed items: load them from Steam and manage them';
	ui.subsButton.style.cssText = listButtonStyle;
	ui.subsButton.addEventListener('click', openSubscriptions);
	const reviewStartRow = document.createElement('div');
	reviewStartRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;
	reviewStartRow.append(ui.reviewButton, ui.resumeButton, ui.pasteButton);
	ui.notInterestedButton = document.createElement('button');
	ui.notInterestedButton.id = 'hide-subscribed-not-interested';
	ui.notInterestedButton.title = 'Show the items hidden as not interesting, and restore them';
	ui.notInterestedButton.style.cssText = listButtonStyle;
	ui.notInterestedButton.addEventListener('click', openNotInterested);
	ui.compareButton = document.createElement('button');
	ui.compareButton.id = 'hide-subscribed-compare';
	ui.compareButton.title = 'Show the items picked on cards side by side: update, size, subscribers and ratios';
	ui.compareButton.style.cssText = listButtonStyle;
	ui.compareButton.addEventListener('click', openCompare);
	ui.notesButton = document.createElement('button');
	ui.notesButton.id = 'hide-subscribed-notes';
	ui.notesButton.title = 'Your private notes and tags, with JSON export and import';
	ui.notesButton.style.cssText = listButtonStyle;
	ui.notesButton.addEventListener('click', openNotes);
	ui.hideRulesButton = document.createElement('button');
	ui.hideRulesButton.id = 'hide-subscribed-hide-rules';
	ui.hideRulesButton.title = 'Hide items for good by title or description keyword, or by author';
	ui.hideRulesButton.style.cssText = listButtonStyle;
	ui.hideRulesButton.addEventListener('click', openHideRules);
	ui.collectionButton = document.createElement('button');
	ui.collectionButton.id = 'hide-subscribed-collection';
	ui.collectionButton.title = 'Collection tools: what you have, and the size of what you are missing';
	ui.collectionButton.style.cssText = listButtonStyle;
	ui.collectionButton.addEventListener('click', openCollection);
	updateReviewButtons();
	ui.subscribeAllButton = document.createElement('button');
	ui.subscribeAllButton.id = 'hide-subscribed-subscribe-all';
	ui.subscribeAllButton.title = 'Subscribe to every unsubscribed listed item, without their required items';
	ui.subscribeAllButton.style.cssText = listButtonStyle;
	ui.subscribeAllButton.addEventListener('click', subscribeToListedItems);

	ui.copyRow = document.createElement('div');
	ui.copyRow.style.cssText = `
            display: flex;
            gap: 4px;
        `;

	ui.copyButton = document.createElement('button');
	ui.copyButton.id = 'hide-subscribed-copy-all';
	ui.copyButton.style.cssText = listButtonStyle + 'flex: 1;';
	ui.copyButton.addEventListener('click', copyListedItems);

	ui.formatSelect = document.createElement('select');
	ui.formatSelect.id = 'hide-subscribed-copy-format';
	ui.formatSelect.title = 'What to copy for each listed item';
	ui.formatSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(COPY_FORMATS)) {
		ui.formatSelect.add(new Option(label, value, false, value === settings.copyFormat));
	}
	ui.formatSelect.addEventListener('change', () => {
		saveSetting('copyFormat', ui.formatSelect.value);
		updateCopyButton();
	});

	ui.titlesToggle = document.createElement('input');
	ui.titlesToggle.type = 'checkbox';
	ui.titlesToggle.id = 'hide-subscribed-copy-titles';
	ui.titlesToggle.checked = settings.copyTitles;
	ui.titlesToggle.addEventListener('change', () => {
		saveSetting('copyTitles', ui.titlesToggle.checked);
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
	titlesLabel.append(ui.titlesToggle, 'Titles');

	ui.copyRow.appendChild(ui.copyButton);
	ui.copyRow.appendChild(ui.formatSelect);
	ui.copyRow.appendChild(titlesLabel);
	updateCopyButton();

	// Only browse pages and user lists are paged: collections are one page,
	// and an app's workshop front page (/app/<appid>/workshop/) is a set of
	// carousels, not a paged list.
	const collectRow = document.createElement('div');
	collectRow.style.cssText = `
            display: ${IS_PAGED_LIST ? 'flex' : 'none'};
            gap: 4px;
        `;

	ui.collectButton = document.createElement('button');
	ui.collectButton.id = 'hide-subscribed-collect';
	ui.collectButton.title = 'Load the following pages of this list in the background, so open and copy cover them too';
	ui.collectButton.style.cssText = listButtonStyle + 'flex: 1;';
	ui.collectButton.addEventListener('click', collectPages);

	ui.collectCountInput = document.createElement('input');
	ui.collectCountInput.id = 'hide-subscribed-collect-count';
	ui.collectCountInput.type = 'number';
	ui.collectCountInput.min = '1';
	ui.collectCountInput.max = '50';
	ui.collectCountInput.value = settings.collectCount;
	ui.collectCountInput.title = 'How many pages to add per click';
	ui.collectCountInput.style.cssText = selectStyle + 'width: 3.5em; text-align: center;';
	ui.collectCountInput.addEventListener('change', () => changeCollectCount(ui.collectCountInput.value));

	ui.forgetButton = document.createElement('button');
	ui.forgetButton.id = 'hide-subscribed-collect-forget';
	ui.forgetButton.textContent = '✕';
	ui.forgetButton.title = 'Forget the added pages';
	ui.forgetButton.style.cssText = listButtonStyle + 'padding: 6px 10px;';
	ui.forgetButton.addEventListener('click', forgetCollected);

	collectRow.append(ui.collectButton, ui.collectCountInput, ui.forgetButton);
	updateCollectButtons();

	const detailsRow = document.createElement('div');
	detailsRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;

	ui.sortSelect = document.createElement('select');
	ui.sortSelect.id = 'hide-subscribed-sort';
	ui.sortSelect.title = 'Order the listed items; details sorts fetch Steam Web API data on demand';
	ui.sortSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(SORTS)) {
		ui.sortSelect.add(new Option(label, value, false, value === settings.sortOrder));
	}
	ui.sortSelect.addEventListener('change', () => {
		saveSetting('sortOrder', ui.sortSelect.value);
		viewDetailsChanged();
	});

	ui.ageSelect = document.createElement('select');
	ui.ageSelect.id = 'hide-subscribed-age-filter';
	ui.ageSelect.title = 'Show only items updated within this period (Steam Web API data, fetched on demand)';
	ui.ageSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(AGE_FILTERS)) {
		ui.ageSelect.add(new Option(label, value, false, value === settings.ageFilter));
	}
	ui.ageSelect.addEventListener('change', () => {
		saveSetting('ageFilter', ui.ageSelect.value);
		viewDetailsChanged();
	});

	ui.detailsStatus = document.createElement('span');
	ui.detailsStatus.id = 'hide-subscribed-details-status';
	ui.detailsStatus.style.cssText = `
            color: #8f98a0;
            font-size: 11px;
        `;

	detailsRow.append(ui.sortSelect, ui.ageSelect, ui.detailsStatus);

	const versionRow = document.createElement('div');
	versionRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;

	ui.versionSelect = document.createElement('select');
	ui.versionSelect.id = 'hide-subscribed-version';
	ui.versionSelect.title = 'Game version the items should be tagged for, remembered per game';
	ui.versionSelect.style.cssText = selectStyle;
	ui.versionSelect.addEventListener('change', () => changeVersion(ui.versionSelect.value));
	updateVersionSelects();

	ui.versionModeSelect = document.createElement('select');
	ui.versionModeSelect.id = 'hide-subscribed-version-mode';
	ui.versionModeSelect.title = 'What to do with items not tagged for the chosen game version';
	ui.versionModeSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(VERSION_MODES)) {
		ui.versionModeSelect.add(new Option(label, value, false, value === settings.versionMode));
	}
	ui.versionModeSelect.addEventListener('change', () => changeVersionMode(ui.versionModeSelect.value));

	ui.cardInfoToggle = document.createElement('input');
	ui.cardInfoToggle.type = 'checkbox';
	ui.cardInfoToggle.id = 'hide-subscribed-card-info';
	ui.cardInfoToggle.addEventListener('change', () => changeCardInfo(ui.cardInfoToggle.checked));
	const cardInfoLabel = document.createElement('label');
	cardInfoLabel.title =
		'Show versions, last update, subscribers and how many of them stayed on every card (Steam Web API data)';
	cardInfoLabel.style.cssText = titlesLabel.style.cssText;
	cardInfoLabel.append(ui.cardInfoToggle, 'Card Info');

	versionRow.append(ui.versionSelect, ui.versionModeSelect, cardInfoLabel);

	ui.seenSelect = document.createElement('select');
	ui.seenSelect.id = 'hide-subscribed-seen-mode';
	ui.seenSelect.title = 'Fade items you already saw, or show only what is new; seen = a second on screen or opened';
	ui.seenSelect.style.cssText = selectStyle;
	for (const [value, { label }] of Object.entries(SEEN_MODES)) {
		ui.seenSelect.add(new Option(label, value, false, value === settings.seenMode));
	}
	ui.seenSelect.addEventListener('change', () => changeSeenMode(ui.seenSelect.value));
	ui.seenClearButton = document.createElement('button');
	ui.seenClearButton.id = 'hide-subscribed-seen-clear';
	ui.seenClearButton.title = 'Forget every seen item, so everything counts as new again';
	ui.seenClearButton.style.cssText = listButtonStyle;
	ui.seenClearButton.addEventListener('click', clearSeen);
	const seenRow = document.createElement('div');
	seenRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;
	seenRow.append(ui.seenSelect, ui.seenClearButton);

	ui.content = document.createElement('div');
	ui.content.style.cssText = `
            flex-direction: column;
            gap: 4px;
        `;
	ui.content.append(
		filterRow,
		ui.openButton,
		reviewStartRow,
		ui.notInterestedButton,
		ui.compareButton,
		ui.notesButton,
		ui.hideRulesButton,
		ui.subsButton,
		ui.collectionButton,
		ui.subscribeAllButton,
		ui.copyRow,
		detailsRow,
		versionRow,
		seenRow,
		collectRow,
	);

	// Outside the collapsible content: it is the point of the panel on a
	// single item page, and stays visible while the panel is collapsed.
	ui.itemSubscribeButton = document.createElement('button');
	ui.itemSubscribeButton.id = 'hide-subscribed-item-subscribe';
	ui.itemSubscribeButton.type = 'button';
	ui.itemSubscribeButton.style.cssText = listButtonStyle;
	// Steam's inline onclick (SubscribeItem) does the work, including its
	// required-items dialog and the login prompt when logged out.
	ui.itemSubscribeButton.addEventListener('click', () => document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.click());

	// Outside the collapsible content for the same reason.
	ui.reviewRow = document.createElement('div');
	ui.reviewRow.id = 'hide-subscribed-review';
	ui.reviewNextButton = document.createElement('button');
	ui.reviewNextButton.id = 'hide-subscribed-review-next';
	ui.reviewNextButton.type = 'button';
	ui.reviewNextButton.addEventListener('click', () => leavePage());
	ui.reviewStopButton = document.createElement('button');
	ui.reviewStopButton.id = 'hide-subscribed-review-stop';
	ui.reviewStopButton.type = 'button';
	ui.reviewStopButton.append(icon('stop'));
	setControlLabel(ui.reviewStopButton, 'Stop the review and forget its remaining items');
	ui.reviewStopButton.addEventListener('click', () => saveReview(null));
	ui.reviewRejectButton = document.createElement('button');
	ui.reviewRejectButton.id = 'hide-subscribed-review-reject';
	ui.reviewRejectButton.type = 'button';
	ui.reviewRejectButton.addEventListener('click', rejectPage);
	ui.reviewLaterButton = document.createElement('button');
	ui.reviewLaterButton.id = 'hide-subscribed-review-later';
	ui.reviewLaterButton.type = 'button';
	setControlLabel(ui.reviewLaterButton, 'Later: move this item to the end of the review');
	ui.reviewLaterButton.addEventListener('click', () => leavePage(true));
	ui.reviewRow.append(ui.reviewNextButton, ui.reviewStopButton, ui.reviewRejectButton, ui.reviewLaterButton);
	createRailPanel();
	const style = document.createElement('style');
	style.textContent = PANEL_CSS;

	ui.panel.append(
		ui.header,
		ui.itemSubscribeButton,
		ui.reviewRow,
		ui.content,
		ui.rail,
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
	document.body.appendChild(ui.panel);
	updatePanelLayout();
	makeMovable(ui.panel, ui.header, moveButton, closeConfig);
}
