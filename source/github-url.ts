import {type GheInstance} from './options-storage.js';

export type PrPage = {
	hostname: string;
	owner: string;
	repo: string;
	number: number;
};

export function parsePrPageUrl(value: string): PrPage | undefined {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return undefined;
	}

	const match = /^\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:\/|$)/.exec(
		url.pathname,
	);
	if (!match) {
		return undefined;
	}

	return {
		hostname: url.hostname.toLowerCase(),
		owner: match[1],
		repo: match[2],
		number: Number.parseInt(match[3], 10),
	};
}

export function getTokenForHost(
	hostname: string,
	githubToken: string,
	instances: GheInstance[],
): string | undefined {
	const normalizedHostname = hostname.toLowerCase();
	if (normalizedHostname === 'github.com') {
		return githubToken;
	}

	return instances.find((instance) => instance.domain === normalizedHostname)
		?.token;
}
