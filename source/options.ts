// eslint-disable-next-line import/no-unassigned-import
import 'webext-base-css';
import browser from 'webextension-polyfill';
import './options.css';
import {
	getGheInstances,
	optionsStorage,
	optionsStorageReady,
	type GheInstance,
} from './options-storage.js';

const instanceList =
	document.querySelector<HTMLDivElement>('#ghe-instance-list');
const domainInput = document.querySelector<HTMLInputElement>('#ghe-domain');
const tokenInput = document.querySelector<HTMLInputElement>('#ghe-token');
const status = document.querySelector<HTMLParagraphElement>('#ghe-status');
const tokenCreationLink = document.querySelector<HTMLAnchorElement>(
	'#token-creation-link',
);
let configuredInstances: GheInstance[] = [];

function normalizeDomain(value: string): string | undefined {
	const domain = value.trim().toLowerCase().replace(/\.$/, '');
	if (!domain || /[/:@?#\s]/.test(domain)) {
		return undefined;
	}

	try {
		const url = new URL(`https://${domain}`);
		return url.hostname === domain && url.port === '' ? domain : undefined;
	} catch {
		return undefined;
	}
}

async function saveInstances(instances: GheInstance[]): Promise<void> {
	await optionsStorageReady;
	await optionsStorage.set({gheInstances: JSON.stringify(instances)});
	await browser.runtime.sendMessage({type: 'sync-ghe-content-scripts'});
}

async function requestHostPermission(domain: string): Promise<boolean> {
	return browser.permissions.request({
		origins: [`https://${domain}/*/pull/*`],
	});
}

function renderInstances(instances: GheInstance[]): void {
	configuredInstances = instances;
	if (!instanceList) {
		return;
	}

	instanceList.replaceChildren();
	for (const [index, instance] of instances.entries()) {
		const row = document.createElement('div');
		row.className = 'ghe-instance-row';
		const domain = document.createElement('input');
		domain.type = 'text';
		domain.value = instance.domain;
		domain.setAttribute('aria-label', 'GHE base domain');
		const token = document.createElement('input');
		token.type = 'password';
		token.value = instance.token;
		token.autocomplete = 'off';
		token.setAttribute('aria-label', 'GHE personal access token');
		const saveButton = document.createElement('button');
		saveButton.type = 'button';
		saveButton.textContent = 'Save';
		saveButton.addEventListener('click', () => {
			void (async () => {
				const normalizedDomain = normalizeDomain(domain.value);
				const updatedToken = token.value.trim();
				if (!normalizedDomain || !updatedToken) {
					if (status) status.textContent = 'Enter a valid domain and token.';
					return;
				}

				if (
					normalizedDomain !== instance.domain &&
					!(await requestHostPermission(normalizedDomain))
				) {
					if (status) status.textContent = 'Host permission was not granted.';
					return;
				}

				if (
					instances.some(
						(item, itemIndex) =>
							itemIndex !== index && item.domain === normalizedDomain,
					)
				) {
					if (status) status.textContent = 'That domain is already configured.';
					return;
				}

				const updated = instances.map((item, itemIndex) =>
					itemIndex === index
						? {domain: normalizedDomain, token: updatedToken}
						: item,
				);
				await saveInstances(updated);
				renderInstances(updated);
				if (status) status.textContent = 'Instance saved.';
			})();
		});
		const removeButton = document.createElement('button');
		removeButton.type = 'button';
		removeButton.textContent = 'Remove';
		removeButton.addEventListener('click', () => {
			const updated = instances.filter((_, itemIndex) => itemIndex !== index);
			void saveInstances(updated).then(() => {
				renderInstances(updated);
			});
		});
		row.append(domain, token, saveButton, removeButton);
		instanceList.append(row);
	}
}

async function init(): Promise<void> {
	await optionsStorageReady;
	await optionsStorage.syncForm('#options-form');
	const options = await optionsStorage.getAll();
	renderInstances(getGheInstances(options));
	updateTokenCreationLink();
}

function updateTokenCreationLink(): void {
	if (!tokenCreationLink) {
		return;
	}

	const domain = normalizeDomain(domainInput?.value ?? '') ?? 'github.com';
	tokenCreationLink.href = new URL(
		'/settings/tokens/new?description=Chainlink%20Extension&scopes=repo',
		`https://${domain}`,
	).href;
}

domainInput?.addEventListener('input', updateTokenCreationLink);
document.querySelector('#add-ghe-instance')?.addEventListener('click', () => {
	void (async () => {
		const domain = normalizeDomain(domainInput?.value ?? '');
		const token = tokenInput?.value.trim() ?? '';
		if (!domain || !token) {
			if (status) status.textContent = 'Enter a valid domain and token.';
			return;
		}

		if (configuredInstances.some((instance) => instance.domain === domain)) {
			if (status) status.textContent = 'That domain is already configured.';
			return;
		}

		if (!(await requestHostPermission(domain))) {
			if (status) status.textContent = 'Host permission was not granted.';
			return;
		}

		await optionsStorageReady;
		const instances = getGheInstances(await optionsStorage.getAll());
		const updated = [...instances, {domain, token}];
		await saveInstances(updated);
		renderInstances(updated);
		if (domainInput) domainInput.value = '';
		if (tokenInput) tokenInput.value = '';
		updateTokenCreationLink();
		if (status) status.textContent = 'Instance added.';
	})();
});

const passwordInput =
	document.querySelector<HTMLInputElement>('#passwordInput');
const toggleVisibilityButton =
	document.querySelector<HTMLButtonElement>('#toggleVisibility');
if (passwordInput && toggleVisibilityButton) {
	toggleVisibilityButton.addEventListener('mousedown', () => {
		passwordInput.type = 'text';
	});
	toggleVisibilityButton.addEventListener('mouseup', () => {
		passwordInput.type = 'password';
	});
	toggleVisibilityButton.addEventListener('mouseleave', () => {
		passwordInput.type = 'password';
	});
}

init().catch((error: unknown) => {
	console.error(error);
});
