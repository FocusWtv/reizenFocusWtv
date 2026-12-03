/** Client-safe herkenning Clevercast item_id vs Bunny GUID (zelfde logica als api/_lib/reportageVideoIds.js). */

const BUNNY_GUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isBunnyVideoGuid(value) {
	const v = String(value || '').trim();
	return BUNNY_GUID_RE.test(v);
}

/** Publiek library-ID (geen geheim). Moet overeenkomen met Vercel `BUNNY_STREAM_LIBRARY_ID`. */
export const BUNNY_STREAM_LIBRARY_ID = '546716';

export function buildClevercastEmbedUrl(accountId, itemId) {
	const account = encodeURIComponent(String(accountId || 'VzaPKg'));
	const item = encodeURIComponent(String(itemId || '').trim());
	return `https://player.clevercast.com/?account_id=${account}&item_id=${item}`;
}

export function buildBunnyEmbedUrl(videoGuid) {
	const guid = encodeURIComponent(String(videoGuid || '').trim());
	const lib = encodeURIComponent(String(BUNNY_STREAM_LIBRARY_ID));
	return `https://player.mediadelivery.net/embed/${lib}/${guid}`;
}