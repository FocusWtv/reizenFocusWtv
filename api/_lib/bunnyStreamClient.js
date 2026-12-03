/** Bunny Stream resolver voor Clevercast → [CC-{itemId}] titelmatch. Server-only. */

import {
	isBunnyVideoGuid,
	normalizeBunnyVideoGuid,
	normalizeClevercastItemId,
} from './reportageVideoIds.js';

/** Bunny VideoModelStatus: 4 = Finished (afspeelbaar). Zie Stream API-ref. */
export const BUNNY_STATUS_FINISHED = 4;

const BUNNY_EMBED_ORIGIN = 'https://player.mediadelivery.net';
const DEFAULT_LOOKUP_TIMEOUT_MS = 2800;
const LIST_ITEMS_PER_PAGE = 100;
const LIST_MAX_PAGES = 20;
const CACHE_POSITIVE_MS = 60 * 60 * 1000;
const CACHE_NO_MATCH_MS = 60 * 1000;

/** @typedef {'playable'|'no_match'|'not_ready'|'ambiguous'|'error'} ResolveStatus */

/** @type {Map<string, { status: ResolveStatus, guid?: string, embedUrl?: string, expiresAt: number }>} */
const lookupCache = new Map();

function getLibraryId() {
	const id = process.env.BUNNY_STREAM_LIBRARY_ID;
	if (!id) return null;
	const n = Number(id);
	return Number.isFinite(n) && n > 0 ? n : null;
}

function getApiKey() {
	return (
		process.env.BUNNY_STREAM_API_KEY ||
		process.env.BUNNY_STREAM_READ_API_KEY ||
		''
	);
}

export function buildBunnyEmbedUrl(libraryId, videoGuid) {
	const lib = encodeURIComponent(String(libraryId));
	const guid = encodeURIComponent(String(videoGuid || '').trim());
	return `${BUNNY_EMBED_ORIGIN}/embed/${lib}/${guid}`;
}

/**
 * Exacte, case-sensitive prefix `[CC-{itemId}]` op Bunny-titel.
 * @param {Array<{ title?: string, guid?: string, status?: number }>} items
 * @param {string} clevercastItemId
 */
export function filterExactCcTitleMatches(items, clevercastItemId) {
	const prefix = `[CC-${clevercastItemId}]`;
	return (items || []).filter(
		(v) => typeof v?.title === 'string' && v.title.startsWith(prefix),
	);
}

/**
 * @param {ReturnType<typeof filterExactCcTitleMatches>} matches
 * @returns {{ status: ResolveStatus, guid?: string }}
 */
export function resolveMatchPlaybackStatus(matches) {
	if (!matches.length) {
		return { status: 'no_match' };
	}
	if (matches.length > 1) {
		return { status: 'ambiguous' };
	}
	const only = matches[0];
	if (only.status === BUNNY_STATUS_FINISHED && only.guid) {
		return { status: 'playable', guid: only.guid };
	}
	return { status: 'not_ready' };
}

function cacheGet(key) {
	const hit = lookupCache.get(key);
	if (!hit) return null;
	if (Date.now() > hit.expiresAt) {
		lookupCache.delete(key);
		return null;
	}
	return hit;
}

function cacheSet(key, entry, ttlMs) {
	lookupCache.set(key, { ...entry, expiresAt: Date.now() + ttlMs });
}

/** Alleen voor geïsoleerde tests. */
export function clearBunnyLookupCacheForTests() {
	lookupCache.clear();
}

/**
 * @param {string} clevercastItemId
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch }} [opts]
 */
export async function resolveClevercastToBunny(clevercastItemId, opts = {}) {
	const itemId = normalizeClevercastItemId(clevercastItemId);
	if (!itemId) {
		return { status: 'error', reason: 'invalid_input' };
	}

	const libraryId = getLibraryId();
	const apiKey = getApiKey();
	if (!libraryId || !apiKey) {
		return { status: 'error', reason: 'config' };
	}

	const cacheKey = `cc:${itemId}`;
	const cached = cacheGet(cacheKey);
	if (cached) {
		return {
			status: cached.status,
			guid: cached.guid,
			embedUrl: cached.embedUrl,
			cached: true,
		};
	}

	const timeoutMs = opts.timeoutMs ?? DEFAULT_LOOKUP_TIMEOUT_MS;
	const fetchImpl = opts.fetchImpl ?? fetch;
	const search = `[CC-${itemId}]`;

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		/** @type {Array<{ title?: string, guid?: string, status?: number }>} */
		const allItems = [];
		let page = 1;
		let totalPages = 1;

		while (page <= totalPages && page <= LIST_MAX_PAGES) {
			const url = `https://video.bunnycdn.com/library/${libraryId}/videos?search=${encodeURIComponent(search)}&itemsPerPage=${LIST_ITEMS_PER_PAGE}&page=${page}`;
			const res = await fetchImpl(url, {
				method: 'GET',
				headers: { Accept: 'application/json', AccessKey: apiKey },
				signal: controller.signal,
			});

			if (!res.ok) {
				return { status: 'error', reason: 'upstream', upstreamStatus: res.status };
			}

			const data = await res.json();
			const items = Array.isArray(data?.items) ? data.items : [];
			allItems.push(...items);

			const totalItems = Number(data?.totalItems);
			if (Number.isFinite(totalItems) && totalItems >= 0) {
				totalPages = Math.max(1, Math.ceil(totalItems / LIST_ITEMS_PER_PAGE));
			} else if (items.length < LIST_ITEMS_PER_PAGE) {
				break;
			} else {
				totalPages = page + 1;
			}

			const matchesSoFar = filterExactCcTitleMatches(allItems, itemId);
			if (matchesSoFar.length > 1) {
				return { status: 'ambiguous' };
			}

			if (items.length === 0) {
				break;
			}
			page += 1;
		}

		const matches = filterExactCcTitleMatches(allItems, itemId);
		const resolved = resolveMatchPlaybackStatus(matches);

		if (resolved.status === 'playable' && resolved.guid) {
			const embedUrl = buildBunnyEmbedUrl(libraryId, resolved.guid);
			cacheSet(cacheKey, { status: 'playable', guid: resolved.guid, embedUrl }, CACHE_POSITIVE_MS);
			return { status: 'playable', guid: resolved.guid, embedUrl };
		}

		if (resolved.status === 'no_match') {
			cacheSet(cacheKey, { status: 'no_match' }, CACHE_NO_MATCH_MS);
		}

		return resolved;
	} catch (err) {
		if (err?.name === 'AbortError') {
			return { status: 'error', reason: 'timeout' };
		}
		return { status: 'error', reason: 'upstream' };
	} finally {
		clearTimeout(timer);
	}
}

/** Directe Bunny-GUID: geen cataloguszoekactie, alleen embed-URL. */
export function resolveDirectBunnyGuid(guid) {
	const normalized = normalizeBunnyVideoGuid(guid);
	if (!normalized) {
		return { status: 'error', reason: 'invalid_input' };
	}
	const libraryId = getLibraryId();
	if (!libraryId) {
		return { status: 'error', reason: 'config' };
	}
	return {
		status: 'playable',
		guid: normalized,
		embedUrl: buildBunnyEmbedUrl(libraryId, normalized),
	};
}

export function isBunnyVideoGuidExport(value) {
	return isBunnyVideoGuid(value);
}