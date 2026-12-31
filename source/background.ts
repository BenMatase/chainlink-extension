import browser from 'webextension-polyfill';
import {
	getGheInstances,
	optionsStorage,
	optionsStorageReady,
} from './options-storage.js';

const gheContentScriptId = 'chainlink-ghe-content';

function getRelativeExtensionPath(path: string): string {
	const extensionRoot = browser.runtime.getURL('/');
	if (path.startsWith(extensionRoot)) {
		return path.slice(extensionRoot.length);
	}

	try {
		const url = new URL(path);
		const rootUrl = new URL(extensionRoot);
		if (url.origin === rootUrl.origin) {
			return url.pathname.replace(/^\/+/, '');
		}
	} catch {
		return path.replace(/^\/+/, '');
	}

	throw new Error(`Content script asset is outside the extension: ${path}`);
}

async function syncGheContentScripts(): Promise<void> {
	await optionsStorageReady;
	const instances = getGheInstances(await optionsStorage.getAll());
	const contentScript = browser.runtime.getManifest().content_scripts?.[0];
	if (!contentScript?.js?.length) {
		return;
	}

	const registered = await browser.scripting.getRegisteredContentScripts({
		ids: [gheContentScriptId],
	});
	if (registered.length > 0) {
		await browser.scripting.unregisterContentScripts({
			ids: [gheContentScriptId],
		});
	}

	const matches = [
		...new Set(instances.map(({domain}) => `https://${domain}/*/pull/*`)),
	];
	if (matches.length === 0) {
		return;
	}

	await browser.scripting.registerContentScripts([
		{
			id: gheContentScriptId,
			matches,
			js: contentScript.js.map((path) => getRelativeExtensionPath(path)),
			css: contentScript.css?.map((path) => getRelativeExtensionPath(path)),
			runAt: 'document_end',
		},
	]);
}

browser.runtime.onMessage.addListener(async (message: unknown) => {
	if (
		typeof message === 'object' &&
		message !== null &&
		'type' in message &&
		message.type === 'sync-ghe-content-scripts'
	) {
		await syncGheContentScripts();
	}
});

browser.runtime.onStartup.addListener(() => {
	void syncGheContentScripts().catch((error: unknown) => {
		console.error(error);
	});
});

browser.runtime.onInstalled.addListener(() => {
	browser.runtime.openOptionsPage().catch((error: unknown) => {
		console.error(error);
	});
	void syncGheContentScripts().catch((error: unknown) => {
		console.error(error);
	});
});
