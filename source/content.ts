import browser from 'webextension-polyfill';
import isEqual from 'lodash/isEqual';
import {
	getGheInstances,
	optionsStorage,
	optionsStorageReady,
	type Options,
} from './options-storage.js';
import {
	generateResults,
	getOctokit,
	type Results,
	type PrIdentifier,
} from './api.js';
import {renderInDiv, showUpdateButton} from './render.js';
import {load, store} from './storage.js';
import {getTokenForHost, parsePrPageUrl} from './github-url.js';

console.log('💈 Content script loaded for', browser.runtime.getManifest().name);

const chainlinkAddedId = 'chainlink-added';
const chainlinkAddedIdSelector = `#${chainlinkAddedId}`;

async function addContent(url: string, parentDiv: HTMLDivElement) {
	const prPage = parsePrPageUrl(url);
	if (!prPage) {
		console.log('chainlink does not care about this page, skipping');
		return;
	}

	await optionsStorageReady;
	const options = await optionsStorage.getAll();
	const gheInstances = getGheInstances(options);
	const token = getTokenForHost(prPage.hostname, options.token, gheInstances);
	if (!token) {
		return;
	}

	const octokit = getOctokit(token, prPage.hostname);

	const sidebarInsertionPoint = options.showInSidebar
		? getSidebarInsertionPoint()
		: undefined;
	const resultParent = sidebarInsertionPoint?.parentElement ?? parentDiv;
	const resultDiv = prepopulateTheResultDiv(
		resultParent,
		sidebarInsertionPoint,
	);
	if (resultDiv === undefined) {
		return;
	}

	const prIdentifier: PrIdentifier = {
		hostname: prPage.hostname,
		owner: prPage.owner,
		repo: prPage.repo,
		number: prPage.number,
	};

	let cachedData: Results | undefined;
	if (options.enableCache) {
		cachedData = await load(prIdentifier);
		if (cachedData !== undefined) {
			renderInDiv(options, resultDiv, cachedData);
		}
	}

	generateResults(octokit, options, prIdentifier)
		.then((data: Results) => {
			if (cachedData === undefined) {
				console.log('no cached data, rendering the fresh data');
				if (options.enableCache) {
					store(prIdentifier, data).catch((error: unknown) => {
						console.error('Failed to store data:', error);
					});
				}

				renderInDiv(options, resultDiv, data);
				return;
			}

			if (options.enableCache && !isEqual(data, cachedData)) {
				console.log(
					'data has changed, storing and showing update button',
					data,
					'vs',
					cachedData,
				);
				store(prIdentifier, data).catch((error: unknown) => {
					console.error('Failed to store data:', error);
				});

				showUpdateButton(resultDiv, data)
					.then(() => {
						console.log('update button shown');
					})
					.catch((error: unknown) => {
						console.error(error);
					});
			}
		})
		.catch((error: unknown) => {
			console.error(error);
		});
}

function prepopulateTheResultDiv(
	parentDiv: HTMLElement,
	beforeElement?: HTMLElement,
): HTMLDivElement | undefined {
	const oldResultDiv = document.body.querySelector(chainlinkAddedIdSelector);

	const alreadyRan = oldResultDiv !== null;
	if (alreadyRan) {
		console.log(
			'seems like extension has already ran on this page, returning existing',
		);
		// Use the injected div as shared state: if it exists, do not run again
		return undefined;
	}

	const resultDiv = document.createElement('div');
	resultDiv.id = chainlinkAddedId;
	resultDiv.classList.toggle('chainlink-sidebar', beforeElement !== undefined);
	resultDiv.style.height = beforeElement ? 'auto' : '110px';
	resultDiv.style.width = '100%';
	resultDiv.style.marginTop = beforeElement ? '0' : '1rem';

	parentDiv.insertBefore(resultDiv, beforeElement ?? null);

	return resultDiv;
}

function getSidebarInsertionPoint(): HTMLElement | undefined {
	const statusHeading = document.querySelector('#overview-status-and-details');
	const sidebarRegion = statusHeading?.closest('[role="region"]');
	return (
		sidebarRegion?.querySelector<HTMLElement>(
			'section[aria-label="Activity"]',
		) ?? undefined
	);
}

type ObserverListener<ExpectedElement extends HTMLDivElement> = (
	element: ExpectedElement,
) => void;

const animation = 'chainlink-selector-observer';

// May need to limit this to one call per page, but for now, it's fine
const registerAnimation = (): void => {
	document.head.append('<style>{`@keyframes ${animation} {}`}</style>');
};

async function delay(ms: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(() => {
			resolve();
		}, ms);
	});
}

export default function observe<Selector extends string>(
	selectors: Selector | readonly Selector[],
	listener: ObserverListener<HTMLDivElement>,
): void {
	const selector =
		typeof selectors === 'string' ? selectors : selectors.join(',\n');
	const seenMark = 'chainlink-seen';

	registerAnimation();

	const rule = document.createElement('style');
	rule.textContent = `
  		@keyframes chainlink-selector-observer {}
		${String(selector)}:not(.${seenMark}) {
			animation: 1ms ${animation};
		}
	`;
	document.body.prepend(rule);

	let called = false;
	(async () => {
		await delay(1000);
		if (!called) {
			console.warn('Chainlink Selector not found on page:', selector);
		}
	})();

	globalThis.addEventListener('animationstart', (event: AnimationEvent) => {
		const target = event.target as HTMLElement;
		if (target.classList.contains(seenMark) || !target.matches(selector)) {
			return;
		}

		called = true;
		target.classList.add(seenMark);
		listener(target);
	});
}

// Observe both header selectors (either may appear); the injected `#chainlink-added`
// element acts as the shared state so only the first match will proceed.
observe(
	['.prc-PageHeader-Description-w-ejP', '#partial-discussion-header'],
	(element) => {
		addContent(globalThis.location.href, element).catch((error: unknown) => {
			console.error(error);
		});
	},
);
