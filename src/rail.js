import { openBackup } from './backup-dialog.js';
import { subscribeToListedItems } from './bulk-subscribe.js';
import { canCollectPages, canForgetCollected, changeLoadOnScroll, collectPages, forgetCollected } from './collect.js';
import { openCollection } from './collection-tools.js';
import { openCompare } from './compare-dialog.js';
import { COPY_FORMATS } from './copy-formats.js';
import { setControlLabel } from './dom.js';
import { applyFilter } from './filter-pass.js';
import { openHideRules } from './hide-rules.js';
import { icon } from './icons.js';
import { openNotes } from './item-notes.js';
import { changeCollectCount, copyListedItems, openListedItems } from './list-actions.js';
import { listedItems } from './listing.js';
import { openNotInterested } from './not-interested-dialog.js';
import { railButtons, ui } from './panel-parts.js';
import { updateButton, updateCopyButton, updateRailButtons, updateVersionSelects } from './panel-updates.js';
import { openPasteList } from './paste-list.js';
import { resumeReview, startReview } from './review.js';
import { changeSeenMode } from './seen.js';
import { AGE_FILTERS, FILTER_MODES, saveSetting, SEEN_MODES, settings, VERSION_MODES } from './settings.js';
import { SORTS } from './sorts.js';
import { openSubscriptions } from './subscriptions.js';
import { changeCardInfo, changeVersion, changeVersionMode, viewDetailsChanged } from './view-details.js';

let configPopover = null;
let configAnchor = null;
let configKind = null;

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

export function isInConfig(node) {
	return Boolean(configPopover?.contains(node));
}

export function closeConfig() {
	configPopover?.remove();
	configPopover = null;
	configAnchor?.setAttribute('aria-expanded', 'false');
	configAnchor = null;
	configKind = null;
	ui.railDetailsStatus = null;
	ui.railVersionSelect = null;
	ui.railCollectButton = null;
	ui.railCollectInput = null;
	ui.railForgetButton = null;
	ui.railLoadOnScroll = null;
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

function filterOptions() {
	return [
		configRow(
			'Subscribed items',
			configSelect(FILTER_MODES, settings.filterMode, (value) => {
				saveSetting('filterMode', value);
				updateButton();
				applyFilter();
			}),
		),
		configRow('Seen items', configSelect(SEEN_MODES, settings.seenMode, changeSeenMode)),
	];
}

function copyOptions() {
	const titles = document.createElement('input');
	titles.type = 'checkbox';
	titles.checked = settings.copyTitles;
	titles.disabled = !COPY_FORMATS[settings.copyFormat].titles;
	titles.addEventListener('change', () => {
		saveSetting('copyTitles', titles.checked);
		updateRailButtons();
	});
	return [
		configRow(
			'Format',
			configSelect(COPY_FORMATS, settings.copyFormat, (value) => {
				saveSetting('copyFormat', value);
				titles.disabled = !COPY_FORMATS[settings.copyFormat].titles;
				updateCopyButton();
			}),
		),
		configRow('Include titles', titles),
	];
}

function viewOptions() {
	ui.railVersionSelect = configSelect({}, '', changeVersion);
	updateVersionSelects();
	const railCardInfo = document.createElement('input');
	railCardInfo.type = 'checkbox';
	railCardInfo.checked = settings.cardInfo;
	railCardInfo.addEventListener('change', () => changeCardInfo(railCardInfo.checked));
	ui.railDetailsStatus = document.createElement('div');
	ui.railDetailsStatus.className = 'swh-config-status';
	ui.railDetailsStatus.textContent = ui.detailsStatus.textContent;
	return [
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
		configRow('Game version', ui.railVersionSelect),
		configRow('Other versions', configSelect(VERSION_MODES, settings.versionMode, changeVersionMode)),
		configRow('Info on cards', railCardInfo),
		ui.railDetailsStatus,
	];
}

function pagesOptions() {
	ui.railCollectInput = document.createElement('input');
	ui.railCollectInput.type = 'number';
	ui.railCollectInput.min = '1';
	ui.railCollectInput.max = '50';
	ui.railCollectInput.value = settings.collectCount;
	ui.railCollectInput.addEventListener('change', () => changeCollectCount(ui.railCollectInput.value));
	ui.railCollectButton = document.createElement('button');
	ui.railCollectButton.type = 'button';
	ui.railCollectButton.className = 'swh-config-action';
	ui.railCollectButton.textContent = ui.collectButton.textContent;
	ui.railCollectButton.disabled = !canCollectPages();
	ui.railCollectButton.addEventListener('click', collectPages);
	ui.railForgetButton = document.createElement('button');
	ui.railForgetButton.type = 'button';
	ui.railForgetButton.className = 'swh-config-action';
	ui.railForgetButton.textContent = 'Forget collected pages';
	ui.railForgetButton.style.display = canForgetCollected() ? '' : 'none';
	ui.railForgetButton.addEventListener('click', forgetCollected);
	ui.railLoadOnScroll = document.createElement('input');
	ui.railLoadOnScroll.type = 'checkbox';
	ui.railLoadOnScroll.checked = settings.loadOnScroll;
	ui.railLoadOnScroll.addEventListener('change', () => changeLoadOnScroll(ui.railLoadOnScroll.checked));
	return [
		configRow('Pages per run', ui.railCollectInput),
		configRow('Load on scroll', ui.railLoadOnScroll),
		ui.railCollectButton,
		ui.railForgetButton,
	];
}

// What each popover holds; the builders return its rows.
const CONFIGS = {
	filter: { heading: 'Filter options', options: filterOptions },
	copy: { heading: 'Copy options', options: copyOptions },
	view: { heading: 'Sort and filter by details', options: viewOptions },
	pages: { heading: 'Collect following pages', options: pagesOptions },
};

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
	title.textContent = CONFIGS[kind].heading;
	const close = document.createElement('button');
	close.type = 'button';
	close.className = 'swh-config-close';
	close.textContent = '×';
	setControlLabel(close, 'Close options');
	close.addEventListener('click', closeConfig);
	heading.append(title, close);
	configPopover.append(heading, ...CONFIGS[kind].options());

	document.body.append(configPopover);
	const rect = anchor.getBoundingClientRect();
	const { left, right } = ui.panel.getBoundingClientRect();
	// Right of the panel, unless only the left has the room.
	const roomRight = document.documentElement.clientWidth - right - 16;
	const width = Math.min(300, Math.max(left - 16, roomRight));
	configPopover.style.width = `${width}px`;
	configPopover.style.left = `${roomRight >= width ? right + 8 : left - 8 - width}px`;
	configPopover.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - configPopover.offsetHeight - 8))}px`;
}

export function createRailPanel() {
	ui.rail = document.createElement('div');
	ui.rail.id = 'hide-subscribed-rail';
	// A paired button and its smaller neighbour must follow each other.
	ui.rail.append(
		makeRailButton('filter', 'filter', () => ui.button.click()),
		makeRailButton('filterConfig', 'settings', (event) => openConfig(event.currentTarget, 'filter')),
		makeRailButton('open', 'open', openListedItems),
		makeRailButton('review', 'review', () => startReview(listedItems)),
		makeRailButton('resume', 'resume', resumeReview),
		makeRailButton('paste', 'paste', openPasteList),
		makeRailButton('notInterested', 'rejectedList', openNotInterested),
		makeRailButton('compare', 'compare', openCompare),
		makeRailButton('notes', 'notes', openNotes),
		makeRailButton('hideRules', 'hide', openHideRules),
		makeRailButton('collection', 'collection', openCollection),
		makeRailButton('subscriptions', 'subscriptions', openSubscriptions),
		makeRailButton('subscribe', 'subscribeAll', subscribeToListedItems),
		makeRailButton('copy', 'copy', copyListedItems),
		makeRailButton('copyConfig', 'format', (event) => openConfig(event.currentTarget, 'copy')),
		makeRailButton('managerExport', 'mod', () => ui.managerExportButton.click()),
		makeRailButton('activeProfile', 'import', () => ui.activeProfileButton.click()),
		makeRailButton('backup', 'backup', openBackup),
		makeRailButton('viewConfig', 'sort', (event) => openConfig(event.currentTarget, 'view')),
		makeRailButton('collectConfig', 'pages', (event) => openConfig(event.currentTarget, 'pages')),
	);
	ui.railFilterCount = document.createElement('span');
	ui.railFilterCount.className = 'swh-rail-count';
	railButtons.filter.classList.add('swh-filter-action', 'swh-rail-paired');
	railButtons.filter.append(ui.railFilterCount);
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
	return ui.rail;
}
