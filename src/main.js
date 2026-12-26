import { runAutoBackups } from './auto-backup.js';
import { updateAutoBackup } from './auto-backup-controls.js';
import { applyFilter } from './filter-pass.js';
import { hooks, scheduleApplyFilter } from './hooks.js';
import { log } from './log.js';
import { ui } from './panel-parts.js';
import {
	setDetailsStatus,
	updateBackupButton,
	updateCollectButtons,
	updateReviewButtons,
	updateSubscribeAllButton,
	updateVersionSelects,
} from './panel-updates.js';
import { createFloatingPanel } from './panel.js';
import { openPreview, updatePreview } from './preview.js';
import { isInConfig } from './rail.js';
import { syncReview } from './review-queue.js';
import { startSeenTracking } from './seen.js';
import { updateSync } from './sync-controls.js';
import { startSync } from './sync.js';

function init() {
	createFloatingPanel();
	startSeenTracking();
	applyFilter();
	updateBackupButton();
	runAutoBackups();
	startSync();
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) return;
		syncReview();
		runAutoBackups();
	});

	const observer = new MutationObserver((mutations) => {
		// Ignore our own panel updates, otherwise the status text feeds the
		// observer back into another pass.
		if (mutations.every((m) => ui.panel.contains(m.target) || isInConfig(m.target))) return;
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
	updateBackup: () => {
		updateBackupButton();
		updateAutoBackup();
		updateSync();
	},
});

if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', init);
} else {
	init();
}
