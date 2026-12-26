import assert from 'node:assert/strict';
import { test } from 'node:test';
import './userscript-stub.js';
import { isBackupDue } from '../src/auto-backup.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 0, 15);

test('a backup is due once its period has passed, and never when off', () => {
	assert.equal(isBackupDue('off', {}, NOW), false);
	assert.equal(isBackupDue('week', {}, NOW), true, 'the first one');
	assert.equal(isBackupDue('week', { savedAt: NOW - 7 * DAY + 1 }, NOW), false);
	assert.equal(isBackupDue('week', { savedAt: NOW - 7 * DAY }, NOW), true);
	assert.equal(isBackupDue('day', { savedAt: NOW - 7 * DAY + 1 }, NOW), true);
});
