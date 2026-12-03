import {
	resolveClevercastToBunny,
	resolveDirectBunnyGuid,
} from './_lib/bunnyStreamClient.js';
import {
	normalizeBunnyVideoGuid,
	normalizeClevercastItemId,
} from './_lib/reportageVideoIds.js';

const CACHE_PLAYABLE = 'public, max-age=3600, s-maxage=3600';
const CACHE_NO_MATCH = 'public, max-age=60, s-maxage=60';
const CACHE_NONE = 'no-store';

function setCacheHeader(res, status) {
	if (status === 'playable') {
		res.setHeader('Cache-Control', CACHE_PLAYABLE);
		return;
	}
	if (status === 'no_match') {
		res.setHeader('Cache-Control', CACHE_NO_MATCH);
		return;
	}
	res.setHeader('Cache-Control', CACHE_NONE);
}

function publicBody(result) {
	const { status, guid, embedUrl } = result;
	if (status === 'playable' && embedUrl && guid) {
		return { status: 'playable', embedUrl };
	}
	if (status === 'no_match') return { status: 'no_match' };
	if (status === 'not_ready') return { status: 'not_ready' };
	if (status === 'ambiguous') return { status: 'ambiguous' };
	return { status: 'error' };
}

async function handler(req, res) {
	if (req.method !== 'GET') {
		return res.status(405).json({ status: 'error' });
	}

	try {
		const q = req.query || {};
		const clevercastItemId = normalizeClevercastItemId(q.clevercastItemId);
		const bunnyGuid = normalizeBunnyVideoGuid(q.bunnyGuid || q.guid);

		if (!clevercastItemId && !bunnyGuid) {
			res.setHeader('Cache-Control', CACHE_NONE);
			return res.status(400).json({ status: 'error' });
		}

		if (bunnyGuid && !clevercastItemId) {
			const direct = resolveDirectBunnyGuid(bunnyGuid);
			setCacheHeader(res, direct.status);
			const code = direct.status === 'playable' ? 200 : 400;
			return res.status(code).json(publicBody(direct));
		}

		const result = await resolveClevercastToBunny(clevercastItemId);
		setCacheHeader(res, result.status);
		if (result.status === 'error') {
			return res.status(502).json(publicBody(result));
		}
		return res.status(200).json(publicBody(result));
	} catch {
		res.setHeader('Cache-Control', CACHE_NONE);
		return res.status(500).json({ status: 'error' });
	}
}

export default handler;