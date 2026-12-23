import { IS_DETAILS_PAGE } from './page.js';
import { bottomCorner, saveSetting, settings } from './settings.js';

// Shorter pointer moves are clicks.
const DRAG_THRESHOLD = 4;
const POSITION_SETTING = IS_DETAILS_PAGE ? 'detailsPanelPosition' : 'panelPosition';

function viewport() {
	const { clientWidth: width, clientHeight: height } = document.documentElement;
	return { width, height };
}

// Keeping the distances from the nearest edges leaves the panel at its side
// when its layout or the window changes size.
export function nearestEdges({ left, top, width, height }, view) {
	const right = view.width - left - width;
	const bottom = view.height - top - height;
	return {
		side: right < left ? 'right' : 'left',
		x: Math.max(0, Math.round(Math.min(left, right))),
		edge: bottom <= top ? 'bottom' : 'top',
		y: Math.max(0, Math.round(Math.min(top, bottom))),
	};
}

// The distance that keeps the whole panel visible.
export function visibleDistance(distance, size, available) {
	return Math.max(0, Math.min(distance, available - size));
}

function placePanel(panel, { side, x, edge, y }) {
	const view = viewport();
	const distanceX = `${visibleDistance(x, panel.offsetWidth, view.width)}px`;
	const distanceY = `${visibleDistance(y, panel.offsetHeight, view.height)}px`;
	panel.style.left = side === 'left' ? distanceX : 'auto';
	panel.style.right = side === 'right' ? distanceX : 'auto';
	panel.style.top = edge === 'top' ? distanceY : 'auto';
	panel.style.bottom = edge === 'bottom' ? distanceY : 'auto';
}

// Dragging `handle` moves the panel; clicking `moveButton`, which is inside the
// handle, sends it to the bottom corner of the other side.
export function makeMovable(panel, handle, moveButton, onDragStart) {
	let position = settings[POSITION_SETTING];
	let start = null;
	let dragged = false;

	handle.style.touchAction = 'none';
	handle.style.userSelect = 'none';
	handle.style.cursor = 'move';

	handle.addEventListener('pointerdown', (event) => {
		const control = event.target.closest('button');
		if (event.button !== 0 || !event.isPrimary || (control && control !== moveButton)) return;
		dragged = false;
		start = { pointerX: event.clientX, pointerY: event.clientY, rect: panel.getBoundingClientRect() };
	});
	// On the document: before the capture below, a fast pointer may already have
	// left the handle.
	document.addEventListener('pointermove', (event) => {
		if (!start || !event.isPrimary) return;
		const moveX = event.clientX - start.pointerX;
		const moveY = event.clientY - start.pointerY;
		if (!dragged) {
			if (Math.hypot(moveX, moveY) < DRAG_THRESHOLD) return;
			dragged = true;
			handle.setPointerCapture(event.pointerId);
			onDragStart();
		}
		const { left, top, width, height } = start.rect;
		position = nearestEdges({ left: left + moveX, top: top + moveY, width, height }, viewport());
		placePanel(panel, position);
	});
	const finish = (event) => {
		if (!start || !event.isPrimary) return;
		start = null;
		if (dragged) saveSetting(POSITION_SETTING, position);
	};
	document.addEventListener('pointerup', finish);
	document.addEventListener('pointercancel', finish);

	moveButton.addEventListener('click', (event) => {
		// The click that ends a drag; keyboard clicks have no detail.
		if (dragged && event.detail > 0) return;
		position = bottomCorner(position.side === 'left' ? 'right' : 'left');
		saveSetting(POSITION_SETTING, position);
		placePanel(panel, position);
	});

	const place = () => placePanel(panel, position);
	window.addEventListener('resize', place);
	new ResizeObserver(place).observe(panel);
	place();
}
