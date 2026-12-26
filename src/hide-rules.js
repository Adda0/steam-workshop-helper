import { itemDetails } from './details.js';
import { makeDialog, makeDialogButton } from './dom.js';
import { hooks } from './hooks.js';

// Permanent hiding rules: title keywords need no data, description
// keywords and authors come from the Web API details.
const HIDE_RULES_KEY = 'hideRules';
export let hideRules = GM_getValue(HIDE_RULES_KEY, []);
let hideRulesDialog = null;
let hideRulesList = null;

export function matchesHideRule(item) {
	if (hideRules.length === 0) return false;
	const d = itemDetails.get(item.id);
	const title = (d?.title || item.title || '').toLowerCase();
	return hideRules.some((rule) => {
		if (rule.type === 'keyword') return title.includes(rule.value);
		if (!d) return false;
		if (rule.type === 'description') return (d.description || '').toLowerCase().includes(rule.value);
		if (rule.type === 'author') return String(d.creator) === rule.value;
		return false;
	});
}

// Before every change: another tab may have changed the rules too.
function syncHideRules() {
	hideRules = GM_getValue(HIDE_RULES_KEY, []);
}

const sameRule = (a, b) => a.type === b.type && a.value === b.value;

export function addHideRule(rule) {
	syncHideRules();
	if (hideRules.some((other) => sameRule(other, rule))) return;
	hideRules = [...hideRules, rule];
	GM_setValue(HIDE_RULES_KEY, hideRules);
	hooks.applyFilter();
	if (hideRulesDialog?.open) renderHideRules();
}

export function removeHideRule(rule) {
	syncHideRules();
	hideRules = hideRules.filter((other) => !sameRule(other, rule));
	GM_setValue(HIDE_RULES_KEY, hideRules);
	hooks.applyFilter();
	if (hideRulesDialog?.open) renderHideRules();
}

// An empty keyword would hide every item.
const isRule = (rule) =>
	['keyword', 'description', 'author'].includes(rule?.type) &&
	[rule.value, rule.label].every((text) => typeof text === 'string') &&
	rule.value !== '';

function restoreHideRules(saved) {
	const valid = saved.filter(isRule);
	for (const { type, value, label } of valid) addHideRule({ type, value, label });
	return valid.length;
}

export const hideRulesBackup = {
	accepts: Array.isArray,
	read: () => GM_getValue(HIDE_RULES_KEY, []),
	restore: restoreHideRules,
};

const ruleKey = ({ type, value }) => `${type}:${value}`;
export const hideRulesSync = {
	keys: [HIDE_RULES_KEY],
	read: () => GM_getValue(HIDE_RULES_KEY, []).map((rule) => [ruleKey(rule), rule]),
	isValid: (key, rule) => isRule(rule) && key === ruleKey(rule),
	apply(changes) {
		syncHideRules();
		const rules = new Map(hideRules.map((rule) => [ruleKey(rule), rule]));
		for (const [key, rule] of changes) {
			if (rule) rules.set(key, rule);
			else rules.delete(key);
		}
		hideRules = [...rules.values()];
		GM_setValue(HIDE_RULES_KEY, hideRules);
		hooks.applyFilter();
		if (hideRulesDialog?.open) renderHideRules();
	},
};

function renderHideRules() {
	const rows = hideRules.map((rule) => {
		const row = document.createElement('div');
		row.className = 'swh-list-row';
		const text = document.createElement('span');
		text.textContent = rule.label;
		row.append(
			text,
			makeDialogButton('', 'Remove', () => removeHideRule(rule)),
		);
		return row;
	});
	hideRulesList.replaceChildren(...rows);
	if (rows.length === 0) hideRulesList.textContent = 'No rules. Add one above, or use Hide Author in a preview.';
}

export function openHideRules() {
	syncHideRules();
	renderHideRules();
	hideRulesDialog.showModal();
}

export function createHideRulesDialog() {
	hideRulesDialog = makeDialog('hide-rules-list', 'Hide Rules', 'Close the rules').dialog;
	const ruleValue = document.createElement('input');
	ruleValue.id = 'hide-subscribed-rule-value';
	ruleValue.className = 'swh-note-input';
	ruleValue.placeholder = 'keyword, or the author’s Steam ID';
	const ruleType = document.createElement('select');
	ruleType.id = 'hide-subscribed-rule-type';
	for (const [value, label] of [
		['keyword', 'Title keyword'],
		['description', 'Description keyword'],
		['author', 'Author Steam ID'],
	])
		ruleType.add(new Option(label, value));
	const ruleAdd = makeDialogButton('rule-add', 'Add Rule', () => {
		const value = ruleValue.value.trim();
		if (!value) return;
		const label = `${ruleType.selectedOptions[0].textContent}: ${value}`;
		addHideRule({
			type: ruleType.value,
			value: ruleType.value === 'author' ? value : value.toLowerCase(),
			label,
		});
		ruleValue.value = '';
	});
	const ruleForm = document.createElement('div');
	ruleForm.className = 'swh-dialog-row';
	ruleForm.append(ruleValue, ruleType, ruleAdd);
	hideRulesList = document.createElement('div');
	hideRulesList.className = 'swh-dialog-body';
	hideRulesDialog.append(ruleForm, hideRulesList);
	return hideRulesDialog;
}
