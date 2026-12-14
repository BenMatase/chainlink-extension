import browser from 'webextension-polyfill';
import {getGheInstances, optionsStorage} from './options-storage.js';

const gheContentScriptId = 'chainlink-ghe-content';

async function syncGheContentScripts(): Promise<void> {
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
			js: contentScript.js,
			css: contentScript.css,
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
