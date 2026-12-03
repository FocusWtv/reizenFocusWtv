/** Clevercast item_id vs Bunny video-GUID (publiek herkenningspatroon). */

const BUNNY_GUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Clevercast item_id: korte alfanumerieke id (geen GUID). */
const CLEVERCAST_ITEM_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

export function isBunnyVideoGuid(value) {
	const v = String(value || '').trim();
	return BUNNY_GUID_RE.test(v);
}

export function isClevercastItemId(value) {
	const v = String(value || '').trim();
	if (!v || isBunnyVideoGuid(v)) return false;
	return CLEVERCAST_ITEM_ID_RE.test(v);
}

export function normalizeBunnyVideoGuid(value) {
	const v = String(value || '').trim();
	return isBunnyVideoGuid(v) ? v : '';
}

export function normalizeClevercastItemId(value) {
	const v = String(value || '').trim();
	return isClevercastItemId(v) ? v : '';
}