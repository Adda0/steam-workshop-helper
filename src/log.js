let debugMode = false;

export function log(...args) {
	if (debugMode) console.log('[HideSubscribed]', ...args);
}
