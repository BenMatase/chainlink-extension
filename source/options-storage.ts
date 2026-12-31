import browser from 'webextension-polyfill';
import OptionsSync from 'webext-options-sync';

export enum SubsectionSortingMethod {
	Ascending = 'Ascending',
	Descending = 'Descending',
}

export type GheInstance = {
	domain: string;
	token: string;
};

export type Options = {
	token: string;
	gheInstances: string;
	showSiblingPrs: boolean;
	showInSidebar: boolean;
	subsectionSortingMethod: SubsectionSortingMethod;
	enableCache: boolean;
};

async function migrateSyncedOptionsToLocal(): Promise<void> {
	const {options} = await browser.storage.sync.get('options');
	if (typeof options !== 'string') {
		return;
	}

	await browser.storage.local.set({options});
	await browser.storage.sync.remove('options');
}

export const optionsStorageReady = migrateSyncedOptionsToLocal();

export const optionsStorage = new OptionsSync<Options>({
	defaults: {
		token: 'Enter your token here',
		gheInstances: '[]',
		showSiblingPrs: true,
		showInSidebar: false,
		subsectionSortingMethod: SubsectionSortingMethod.Descending,
		enableCache: true,
	},
	migrations: [OptionsSync.migrations.removeUnused],
	storageType: 'local',
	logging: false,
});

export function getGheInstances(options: Options): GheInstance[] {
	try {
		const instances = JSON.parse(options.gheInstances) as unknown;
		if (!Array.isArray(instances)) {
			return [];
		}

		return instances.filter(
			(instance): instance is GheInstance =>
				typeof instance?.domain === 'string' &&
				typeof instance?.token === 'string',
		);
	} catch {
		return [];
	}
}
