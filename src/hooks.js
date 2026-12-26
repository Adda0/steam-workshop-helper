const nothing = () => {};

// The filter pass, the preview and the panel show what the feature modules
// hold, so they import those modules. Features reach back up only through
// these hooks, filled in by main.js: importing upwards would tie everything
// into one cycle. Unset, as in tests, a hook does nothing.
export const hooks = {
	applyFilter: nothing,
	openPreview: nothing,
	updatePreview: nothing,
	updateReviewButtons: nothing,
	updateSubscribeAllButton: nothing,
	updateCollectButtons: nothing,
	updateVersionSelects: nothing,
	setDetailsStatus: nothing,
	updateBackup: nothing,
};

let applyScheduled = false;

export function scheduleApplyFilter() {
	if (applyScheduled) return;
	applyScheduled = true;
	requestAnimationFrame(() => {
		applyScheduled = false;
		hooks.applyFilter();
	});
}
