import { activePackageMatches, activeProfile, activeWorkshopIds } from './active-profile.js';

export function activeListMatch(id) {
	if (activeWorkshopIds.has(id)) return 'In active-list export';
	if (activePackageMatches.has(id)) return 'Package in active list';
	return '';
}

export function activeListStatus(id, subscribed) {
	if (!id || !activeProfile) return '';
	return activeListMatch(id) || (subscribed ? 'Subscribed · no active-list match' : 'No active-list match');
}
