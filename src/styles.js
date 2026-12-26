export const PANEL_CSS = `
			#hide-subscribed-container {
				box-sizing: border-box;
				max-height: calc(100vh - 40px);
				overflow-y: auto;
				scrollbar-width: thin;
			}
			#hide-subscribed-rail {
				grid-template-columns: 42px 24px;
				gap: 4px;
			}
			#hide-subscribed-container .swh-rail-count {
				font-size: 9px;
				font-weight: normal;
				font-variant-numeric: tabular-nums;
				line-height: 10px;
				letter-spacing: -0.2px;
				white-space: nowrap;
				pointer-events: none;
			}
			#hide-subscribed-container .swh-icon {
				width: 20px;
				height: 20px;
				display: block;
				fill: none;
				stroke: currentColor;
				stroke-width: 1.8;
				stroke-linecap: round;
				stroke-linejoin: round;
				pointer-events: none;
			}
			#hide-subscribed-container .swh-header-button {
				width: 24px;
				height: 24px;
				padding: 2px;
				color: #c6d4df;
				background: none;
				border: none;
				border-radius: 2px;
				cursor: pointer;
			}
			#hide-subscribed-container #hide-subscribed-move {
				cursor: move;
			}
			#hide-subscribed-container[data-panel-mode="rail"] .swh-header-button {
				width: 23px;
				padding: 2px 1px;
			}
			#hide-subscribed-container .swh-rail-button {
				box-sizing: border-box;
				width: 100%;
				height: 34px;
				display: grid;
				place-items: center;
				padding: 6px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				cursor: pointer;
			}
			#hide-subscribed-rail > .swh-rail-button {
				grid-column: 1 / -1;
			}
			#hide-subscribed-rail > .swh-rail-paired {
				grid-column: 1;
			}
			#hide-subscribed-rail > .swh-filter-action {
				grid-template-rows: 16px 10px;
				padding: 4px 0;
			}
			#hide-subscribed-rail > .swh-filter-action .swh-icon {
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-rail > .swh-rail-gear {
				grid-column: 2;
				padding: 4px;
			}
			#hide-subscribed-rail > .swh-rail-gear .swh-icon {
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-review {
				display: grid;
				grid-template-columns: 1fr auto;
				gap: 4px;
			}
			#hide-subscribed-item-actions {
				display: grid;
				grid-template-columns: 1fr auto;
				gap: 4px;
			}
			#hide-subscribed-container[data-panel-mode="rail"] #hide-subscribed-review {
				grid-template-columns: 42px 24px;
			}
			#hide-subscribed-review-stop {
				justify-items: center;
			}
			#hide-subscribed-review .swh-icon {
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-review > .swh-rail-button {
				padding: 4px 0;
			}
			#hide-subscribed-container .swh-review-button {
				padding: 6px 10px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				font-size: 13px;
				font-weight: bold;
				white-space: nowrap;
				cursor: pointer;
			}
			/* Buttons and links have different fonts by default. */
			#hide-subscribed-preview .swh-dialog-row .swh-review-button {
				font-family: inherit;
				line-height: normal;
			}
			#hide-subscribed-container a.swh-review-button {
				text-decoration: none;
			}
			#hide-subscribed-container .swh-review-button:disabled {
				opacity: 0.5;
				cursor: default;
			}
			#hide-subscribed-container .swh-dialog {
				box-sizing: border-box;
				width: min(860px, calc(100vw - 32px));
				max-width: none;
				height: min(900px, calc(100vh - 32px));
				max-height: none;
				padding: 14px;
				color: #c6d4df;
				background: #1b2838;
				border: 1px solid #66c0f4;
				border-radius: 4px;
				font-size: 14px;
				line-height: 1.45;
			}
			#hide-subscribed-container #hide-subscribed-review-choice {
				width: min(420px, calc(100vw - 32px));
				height: fit-content;
			}
			#hide-subscribed-container .swh-dialog[open] {
				display: flex;
				flex-direction: column;
				gap: 10px;
			}
			#hide-subscribed-container .swh-dialog::backdrop {
				background: rgba(0,0,0,0.65);
			}
			#hide-subscribed-container .swh-dialog-row {
				display: flex;
				align-items: center;
				flex-wrap: wrap;
				gap: 6px;
			}
			#hide-subscribed-container .swh-dialog-title {
				flex: 1;
				color: #fff;
				font-size: 18px;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-container .swh-dialog-row > .swh-review-navigation {
				display: flex;
				flex: none;
				align-items: center;
				gap: 6px;
				margin-left: auto;
			}
			/* One line: long labels shorten, so the arrows stay in view. */
			@media (min-width: 700px) {
				#hide-subscribed-container #hide-subscribed-preview-actions {
					flex-wrap: nowrap;
				}
				#hide-subscribed-preview-actions > .swh-review-button {
					overflow: hidden;
					text-overflow: ellipsis;
				}
			}
			#hide-subscribed-container .swh-dialog-body {
				flex: 1;
				min-height: 0;
				overflow-y: auto;
				overscroll-behavior: contain;
				scrollbar-width: thin;
			}
			#hide-subscribed-container #hide-subscribed-not-interested-list {
				width: min(560px, calc(100vw - 32px));
				height: fit-content;
				max-height: calc(100vh - 32px);
			}
			#hide-subscribed-auto-backup,
			#hide-subscribed-sync-section {
				margin-top: 16px;
				padding-top: 12px;
				border-top: 1px solid #2a475e;
			}
			#hide-subscribed-container .swh-backup-row {
				display: flex;
				flex-wrap: wrap;
				align-items: center;
				gap: 8px;
				margin-top: 8px;
			}
			#hide-subscribed-backup-address {
				flex: 1 1 100%;
			}
			#hide-subscribed-backup-server-status:not(:empty) {
				margin: 8px 0;
				color: #fff;
			}
			#hide-subscribed-container .swh-list-row {
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 12px;
				padding: 4px 8px 4px 0;
			}
			#hide-subscribed-container .swh-list-row a {
				color: #67c1f5;
				overflow-wrap: anywhere;
			}
			/* The preview takes the whole window. In percent, as 100vw would
			   reach under the page's scroll bar. */
			#hide-subscribed-container #hide-subscribed-preview {
				width: 100%;
				height: 100%;
				padding: 10px 14px;
				border: none;
				border-radius: 0;
				scrollbar-color: #4d6b80 transparent;
			}
			#hide-subscribed-preview-image {
				display: block;
				max-width: 100%;
				max-height: 360px;
				margin: 0 auto 10px;
			}
			#hide-subscribed-preview-upcoming {
				display: none;
			}
			#hide-subscribed-preview-hints:not([hidden]) {
				margin: 0 0 10px;
				padding: 8px 10px;
				background: #20303f;
				border-left: 3px solid #8f98a0;
				font-size: 13px;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-hints > div + div {
				margin-top: 6px;
			}
			/* Image beside the facts while the description is below them. */
			@media (min-width: 700px) and (max-width: 1199.98px) {
				#hide-subscribed-preview-media {
					display: grid;
					grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
					column-gap: 14px;
				}
				#hide-subscribed-preview-image {
					max-height: 260px;
				}
				#hide-subscribed-preview-shots {
					grid-column: 1 / -1;
				}
			}
			/* Media | description | notes above the buttons. */
			@media (min-width: 1200px) {
				#hide-subscribed-container #hide-subscribed-preview[open] {
					display: grid;
					grid-template:
						"media head head" auto
						"media text side" minmax(0, 1fr)
						"media text actions" auto / clamp(340px, 30vw, 900px) minmax(0, 1fr) 280px;
					gap: 10px 16px;
				}
				#hide-subscribed-container #hide-subscribed-preview-body {
					display: contents;
				}
				#hide-subscribed-preview > .swh-dialog-row {
					grid-area: head;
				}
				#hide-subscribed-preview-media {
					grid-area: media;
				}
				#hide-subscribed-preview-description {
					grid-area: text;
				}
				#hide-subscribed-preview-side {
					grid-area: side;
				}
				#hide-subscribed-preview :is(#hide-subscribed-preview-media, #hide-subscribed-preview-description, #hide-subscribed-preview-side) {
					overflow-y: auto;
					padding-right: 6px;
					overscroll-behavior: contain;
					scrollbar-width: thin;
				}
				#hide-subscribed-preview-image {
					max-height: 45vh;
				}
				#hide-subscribed-preview-shots:not([hidden]) {
					display: grid;
					grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
				}
				#hide-subscribed-preview #hide-subscribed-preview-shots img {
					box-sizing: border-box;
					width: 100%;
					height: auto;
					aspect-ratio: 16 / 9;
				}
				#hide-subscribed-container #hide-subscribed-preview-screenshots {
					display: none;
				}
				#hide-subscribed-preview-upcoming:not([hidden]) {
					display: block;
					color: #8f98a0;
					font-size: 12px;
				}
				#hide-subscribed-preview-upcoming::before {
					content: "Up next";
					color: #67c1f5;
				}
				#hide-subscribed-preview-upcoming > div {
					overflow: hidden;
					text-overflow: ellipsis;
					white-space: nowrap;
				}
				#hide-subscribed-container #hide-subscribed-preview-actions {
					grid-area: actions;
					display: grid;
					grid-template-columns: minmax(0, 1fr) auto;
					align-items: stretch;
				}
				#hide-subscribed-preview-actions > .swh-review-button {
					text-align: center;
				}
				#hide-subscribed-preview-actions > :is(#hide-subscribed-preview-subscribe, #hide-subscribed-preview-subscribe-required, .swh-review-navigation) {
					grid-column: 1 / -1;
				}
				#hide-subscribed-preview-actions > .swh-review-button[data-key]::after {
					content: attr(data-key) / "";
					margin-left: 6px;
					opacity: 0.6;
					font-weight: normal;
				}
				#hide-subscribed-preview-actions .swh-review-navigation > * {
					flex: 1;
					text-align: center;
				}
			}
			#hide-subscribed-container #hide-subscribed-preview-subscribe {
				background: #4c6b22;
			}
			#hide-subscribed-container #hide-subscribed-preview-subscribe.swh-unsubscribe {
				background: #7a3b34;
			}
			/* Over the inline colours of the panel's buttons. */
			#hide-subscribed-container .swh-undo {
				color: #1b2838 !important;
				background: #e5b143 !important;
			}
			#hide-subscribed-container #hide-subscribed-preview-reject .swh-icon {
				display: inline-block;
				width: 15px;
				height: 15px;
				margin-right: 5px;
				vertical-align: -3px;
			}
			#hide-subscribed-preview-required {
				margin: 0 0 10px;
				padding: 8px 10px;
				color: #ffd173;
				background: #20303f;
				border-left: 3px solid #e3b566;
				font-size: 13px;
			}
			#hide-subscribed-preview-required a {
				color: #67c1f5;
				text-decoration: underline;
			}
			#hide-subscribed-container :is(.swh-replacement, .swh-compatibility, #hide-subscribed-collection-readiness-results) a {
				color: #67c1f5;
				text-decoration: underline;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-container .swh-replacement-links button {
		margin-left: 8px;
	}
	#hide-subscribed-container :is(.swh-replacement-links, #hide-subscribed-collection-readiness-results ul) {
				list-style: disc;
				margin: 4px 0 8px;
				padding-left: 24px;
			}
			#hide-subscribed-preview-replacements:not([hidden]) {
				margin: 8px 0 10px;
				padding: 8px 10px;
				background: #20303f;
				border-left: 3px solid #67c1f5;
			}
			#hide-subscribed-container :is(#hide-subscribed-item-replacement-list, #hide-subscribed-item-compatibility-reports) {
				width: min(560px, calc(100vw - 32px));
				height: fit-content;
				max-height: calc(100vh - 32px);
			}
			#hide-subscribed-container:not([data-panel-mode="rail"]) .swh-item-button .swh-icon,
			#hide-subscribed-container[data-panel-mode="rail"] .swh-item-button > span {
				display: none;
			}
			#hide-subscribed-container[data-panel-mode="rail"] .swh-item-button:not([hidden]) {
				display: grid;
				place-items: center;
				height: 34px;
				padding: 6px;
			}
			#hide-subscribed-preview-compatibility:not([hidden]) {
				margin: 8px 0;
			}
			#hide-subscribed-preview-compatibility summary {
				cursor: pointer;
				color: #67c1f5;
			}
			#hide-subscribed-container .swh-compatibility > div + div {
				margin-top: 8px;
			}
			#hide-subscribed-item-active-status:not(:empty),
			#hide-subscribed-preview-active-status:not(:empty) {
				color: #a4d7f5;
				font-size: 12px;
				white-space: normal;
			}
			#hide-subscribed-container[data-panel-mode="rail"] #hide-subscribed-item-active-status {
				width: 70px;
				font-size: 10px;
			}
			#hide-subscribed-preview-screenshots {
				align-self: center;
				color: #8f98a0;
				background: none;
				border: none;
				font-size: 12px;
				text-decoration: underline;
				cursor: pointer;
			}
			#hide-subscribed-preview-screenshots:hover {
				color: #67c1f5;
			}
			#hide-subscribed-preview-shots:not([hidden]) {
				display: flex;
				flex-wrap: wrap;
				justify-content: center;
				gap: 6px;
				margin-bottom: 10px;
			}
			#hide-subscribed-preview-shots img {
				width: 96px;
				height: 96px;
				object-fit: cover;
				border: 2px solid transparent;
				border-radius: 3px;
				cursor: pointer;
			}
			#hide-subscribed-preview-shots img.swh-shot-active {
				border-color: #67c1f5;
			}
			#hide-subscribed-preview-meta {
				margin-bottom: 10px;
				color: #8f98a0;
				font-size: 12px;
			}
			#hide-subscribed-preview-meta .swh-facts {
				display: grid;
				grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
				gap: 4px;
			}
			#hide-subscribed-preview-meta .swh-facts > * {
				padding: 4px 8px;
				color: #8f98a0;
				background: #20303f;
				border-radius: 2px;
				font-size: 11px;
				line-height: 1.35;
				text-decoration: none;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-meta .swh-facts strong {
				display: block;
				color: #fff;
				font-size: 13px;
			}
			#hide-subscribed-preview-meta .swh-facts a strong {
				color: #67c1f5;
			}
			#hide-subscribed-preview-meta .swh-tags {
				display: flex;
				flex-wrap: wrap;
				gap: 4px;
				margin-top: 6px;
			}
			#hide-subscribed-preview-meta .swh-tags > span {
				padding: 1px 7px;
				color: #c6d4df;
				background: #2a475e;
				border-radius: 8px;
			}
			#hide-subscribed-preview-description {
				white-space: pre-wrap;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-preview-description img {
				max-width: 100%;
			}
			#hide-subscribed-preview-description a {
				color: #67c1f5;
				text-decoration: underline;
			}
			#hide-subscribed-preview-description :is(h3, h4, h5) {
				margin: 10px 0 4px;
				color: #67c1f5;
				font-weight: bold;
			}
			#hide-subscribed-preview-description h3 {
				font-size: 18px;
			}
			#hide-subscribed-preview-description h4 {
				font-size: 16px;
			}
			#hide-subscribed-preview-description h5 {
				font-size: 14px;
			}
			#hide-subscribed-preview-description :is(ul, ol) {
				margin: 4px 0;
				padding-left: 24px;
				white-space: normal;
			}
			#hide-subscribed-preview-description ul {
				list-style: disc;
			}
			#hide-subscribed-preview-description ol {
				list-style: decimal;
			}
			#hide-subscribed-preview-description li {
				white-space: pre-wrap;
			}
			#hide-subscribed-preview-description table {
				border-collapse: collapse;
				white-space: normal;
			}
			#hide-subscribed-preview-description :is(th, td) {
				padding: 4px 8px;
				border: 1px solid #4d6b80;
			}
			#hide-subscribed-preview-description :is(blockquote, pre) {
				margin: 6px 0;
				padding: 8px;
				background: #14202c;
				white-space: pre-wrap;
			}
			#hide-subscribed-preview-description .swh-spoiler:not(:hover) {
				color: #000;
				background: #000;
			}
			#hide-subscribed-container .swh-rail-button:disabled {
				opacity: 0.4;
				cursor: default;
			}
			#hide-subscribed-container .swh-rail-button:hover:not(:disabled),
			#hide-subscribed-container .swh-rail-button[aria-expanded="true"],
			#hide-subscribed-container .swh-header-button:hover {
				color: #1b2838;
				background: #67c1f5 !important;
			}
			#hide-subscribed-container button:focus-visible,
			#hide-subscribed-container a.swh-review-button:focus-visible,
			#hide-subscribed-config button:focus-visible,
			#hide-subscribed-config select:focus-visible,
			#hide-subscribed-config input:focus-visible {
				outline: 2px solid #67c1f5;
				outline-offset: 1px;
			}
			#hide-subscribed-config {
				box-sizing: border-box;
				position: fixed;
				z-index: 1000000;
				display: flex;
				flex-direction: column;
				gap: 10px;
				max-height: calc(100vh - 16px);
				overflow-y: auto;
				padding: 12px;
				color: #c6d4df;
				background: #1b2838;
				border: 1px solid #66c0f4;
				border-radius: 4px;
				box-shadow: 0 2px 12px rgba(0,0,0,0.65);
				font-family: "Motiva Sans", Arial, sans-serif;
				font-size: 13px;
			}
			#hide-subscribed-config .swh-config-heading,
			#hide-subscribed-config .swh-config-row {
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 12px;
			}
			#hide-subscribed-config .swh-config-close {
				padding: 0 4px;
				color: #c6d4df;
				background: none;
				border: none;
				font-size: 20px;
				cursor: pointer;
			}
			#hide-subscribed-config .swh-config-select,
			#hide-subscribed-config input[type="number"] {
				max-width: 175px;
				padding: 5px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
			}
			#hide-subscribed-config .swh-config-action {
				padding: 7px 10px;
				color: #fff;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				cursor: pointer;
			}
			#hide-subscribed-config .swh-config-status {
				color: #8f98a0;
				font-size: 11px;
			}
			.swh-collected-pages {
				grid-column: 1 / -1;
				clear: both;
				min-width: 0;
				color: #c6d4df;
				font: 13px "Motiva Sans", Arial, sans-serif;
			}
			.swh-collected-grid {
				display: grid;
				grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
				column-gap: 12px;
			}
			.swh-collected-card {
				position: relative;
				min-width: 0;
				margin-bottom: 12px;
				background: #1b2838;
			}
			.swh-collected-card a {
				display: block;
				padding: 6px;
				color: #fff;
				overflow-wrap: anywhere;
			}
			.swh-collected-card img {
				display: block;
				width: 100%;
				aspect-ratio: 1;
				object-fit: cover;
				margin-bottom: 6px;
			}
			.swh-collected-card .swh-collected-subscribed {
				padding: 0 6px 6px;
				color: #a4d7f5;
			}
			.swh-page-footer {
				display: flex;
				align-items: center;
				flex-wrap: wrap;
				gap: 8px;
				padding: 12px 0;
				overflow-anchor: none;
			}
			.swh-page-footer button {
				padding: 6px 12px;
				border: 0;
				border-radius: 2px;
				background: #2a475e;
				color: #fff;
				cursor: pointer;
			}
			.swh-page-footer button:disabled {
				opacity: 0.6;
				cursor: default;
			}
			.swh-note {
				padding: 4px 10px;
				font-family: "Motiva Sans", Arial, sans-serif;
				font-size: 11px;
				line-height: 15px;
			}
			.workshopItem > .swh-note {
				padding: 2px 0;
			}
			.collectionItemDetails > .swh-note {
				padding: 2px 0;
			}
			.swh-note-info > span {
				white-space: nowrap;
			}
			.swh-note-info {
				color: #8f98a0;
			}
			.swh-note-badge {
				width: fit-content;
				padding: 0 6px;
				color: #1b2838;
				background: #e5b143;
				border-radius: 2px;
				font-weight: bold;
			}
			.swh-card-actions {
				position: absolute;
				top: 4px;
				right: 4px;
				z-index: 6;
				display: flex;
				gap: 4px;
				opacity: 0;
			}
			*:hover > .swh-card-actions,
			.swh-card-actions:focus-within {
				opacity: 1;
			}
			.swh-card-action {
				width: 24px;
				height: 24px;
				padding: 3px;
				color: #ffffff;
				background: rgba(27, 40, 56, 0.92);
				border: 1px solid #66c0f4;
				border-radius: 3px;
				cursor: pointer;
			}
			.swh-card-action:hover:not(:disabled) {
				color: #1b2838;
				background: #67c1f5;
			}
			.swh-card-action:disabled {
				opacity: 0.4;
				cursor: default;
			}
			.swh-card-actions:has(.swh-active) {
				opacity: 1;
			}
			.swh-card-action.swh-active {
				color: #1b2838;
				background: #e5b143;
			}
			#hide-subscribed-container #hide-subscribed-compare-items {
				width: min(920px, calc(100vw - 32px));
			}
			#hide-subscribed-container .swh-compare-table {
				border-collapse: separate;
				border-spacing: 0;
				font-size: 12px;
			}
			#hide-subscribed-container .swh-compare-table th,
			#hide-subscribed-container .swh-compare-table td {
				padding: 4px 8px;
				color: #c6d4df;
				background: #1b2838;
				border-bottom: 1px solid #2a475e;
				white-space: nowrap;
			}
			#hide-subscribed-container .swh-compare-table td,
			#hide-subscribed-container .swh-compare-table thead th {
				text-align: right;
				font-variant-numeric: tabular-nums;
			}
			#hide-subscribed-container .swh-compare-table thead th {
				position: sticky;
				top: 0;
				z-index: 1;
			}
			#hide-subscribed-container .swh-compare-table th:first-child {
				position: sticky;
				left: 0;
				text-align: left;
			}
			#hide-subscribed-container .swh-compare-table thead th:first-child {
				z-index: 2;
			}
			#hide-subscribed-container .swh-compare-table thead button {
				padding: 0;
				color: inherit;
				background: none;
				border: none;
				font: inherit;
				cursor: pointer;
			}
			#hide-subscribed-container .swh-compare-table tbody th > div {
				display: flex;
				align-items: center;
				gap: 8px;
				width: min(340px, 45vw);
				white-space: normal;
			}
			#hide-subscribed-container .swh-compare-table a {
				flex: 1;
				color: #67c1f5;
				overflow-wrap: anywhere;
			}
			#hide-subscribed-container .swh-compare-handle {
				cursor: grab;
			}
			#hide-subscribed-container .swh-compare-handle .swh-icon {
				display: block;
				width: 16px;
				height: 16px;
			}
			#hide-subscribed-container .swh-dragged {
				opacity: 0.5;
			}
			#hide-subscribed-container .swh-note-input {
				box-sizing: border-box;
				width: 100%;
				padding: 6px;
				color: #c6d4df;
				background: #2a475e;
				border: none;
				border-radius: 2px;
				font-family: inherit;
				font-size: 13px;
				resize: vertical;
			}
			.swh-card-action .swh-icon {
				width: 16px;
				height: 16px;
				display: block;
				fill: none;
				stroke: currentColor;
				stroke-width: 1.8;
				stroke-linecap: round;
				stroke-linejoin: round;
				pointer-events: none;
			}
		`;
