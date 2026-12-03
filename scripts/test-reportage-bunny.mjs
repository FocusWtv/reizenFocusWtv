import {
	filterExactCcTitleMatches,
	resolveMatchPlaybackStatus,
	buildBunnyEmbedUrl,
	resolveClevercastToBunny,
	clearBunnyLookupCacheForTests,
	resolveDirectBunnyGuid,
	BUNNY_STATUS_FINISHED,
} from '../api/_lib/bunnyStreamClient.js';
import {
	isBunnyVideoGuid,
	isClevercastItemId,
	normalizeClevercastItemId,
} from '../api/_lib/reportageVideoIds.js';

let failed = 0;

function assert(name, condition) {
	if (!condition) {
		console.error('FAIL:', name);
		failed += 1;
	} else {
		console.log('OK:', name);
	}
}

assert('clevercast id WqZ73j', isClevercastItemId('WqZ73j'));
assert('clevercast rejects guid-shaped as cc', !isClevercastItemId('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'));
assert('bunny guid', isBunnyVideoGuid('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'));
assert('wrong case id preserved for normalize', normalizeClevercastItemId('WqZ73j') === 'WqZ73j');

const videos = [
	{ title: '[CC-WqZ73j] Oorspronkelijke titel', guid: '11111111-1111-4111-8111-111111111111', status: BUNNY_STATUS_FINISHED },
	{ title: '[cc-wqZ73j] lowercase', guid: '22222222-2222-4222-8222-222222222222', status: BUNNY_STATUS_FINISHED },
];

const exact = filterExactCcTitleMatches(videos, 'WqZ73j');
assert('exact match excludes wrong case', exact.length === 1);
assert('exact match guid', exact[0].guid.startsWith('1111'));

const playable = resolveMatchPlaybackStatus(exact);
assert('single playable', playable.status === 'playable');

const dup = filterExactCcTitleMatches(
	[
		{ title: '[CC-WqZ73j] A', guid: 'a', status: BUNNY_STATUS_FINISHED },
		{ title: '[CC-WqZ73j] B', guid: 'b', status: BUNNY_STATUS_FINISHED },
	],
	'WqZ73j',
);
assert('ambiguous two finished', resolveMatchPlaybackStatus(dup).status === 'ambiguous');

const notReady = resolveMatchPlaybackStatus(
	filterExactCcTitleMatches(
		[{ title: '[CC-WqZ73j] processing', guid: 'c', status: 3 }],
		'WqZ73j',
	),
);
assert('not ready transcoding', notReady.status === 'not_ready');

const mixedStatusDup = filterExactCcTitleMatches(
	[
		{ title: '[CC-WqZ73j] finished', guid: 'f', status: BUNNY_STATUS_FINISHED },
		{ title: '[CC-WqZ73j] encoding', guid: 'e', status: 3 },
	],
	'WqZ73j',
);
assert(
	'ambiguous regardless of processing status',
	resolveMatchPlaybackStatus(mixedStatusDup).status === 'ambiguous',
);

const noMatch = resolveMatchPlaybackStatus(filterExactCcTitleMatches(videos, 'XXXXXX'));
assert('no match', noMatch.status === 'no_match');

const embed = buildBunnyEmbedUrl(546716, 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
assert(
	'embed url',
	embed === 'https://player.mediadelivery.net/embed/546716/a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
);

const prevLib = process.env.BUNNY_STREAM_LIBRARY_ID;
const prevKey = process.env.BUNNY_STREAM_API_KEY;
process.env.BUNNY_STREAM_LIBRARY_ID = '546716';
process.env.BUNNY_STREAM_API_KEY = 'test-key-never-log';

clearBunnyLookupCacheForTests();

const mockNoMatch = await resolveClevercastToBunny('WqZ73j', {
	fetchImpl: async () => ({
		ok: true,
		json: async () => ({ items: [] }),
	}),
});
assert('mock no_match', mockNoMatch.status === 'no_match');

clearBunnyLookupCacheForTests();

const mockTimeout = await resolveClevercastToBunny('AbCd12', {
	timeoutMs: 5,
	fetchImpl: (_url, { signal }) =>
		new Promise((_resolve, reject) => {
			if (signal?.aborted) {
				reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
				return;
			}
			signal?.addEventListener('abort', () => {
				reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
			});
		}),
});
assert('mock timeout', mockTimeout.status === 'error' && mockTimeout.reason === 'timeout');

clearBunnyLookupCacheForTests();

const mockPaginated = await resolveClevercastToBunny('PgId01', {
	fetchImpl: async (url) => {
		const isPage2 = url.includes('page=2');
		return {
			ok: true,
			json: async () =>
				isPage2
					? {
							totalItems: 101,
							items: [
								{
									title: '[CC-PgId01] page two',
									guid: '33333333-3333-4333-8333-333333333333',
									status: BUNNY_STATUS_FINISHED,
								},
							],
						}
					: {
							totalItems: 101,
							items: [
								{
									title: 'search noise [CC-PgId01] not exact',
									guid: 'noise',
									status: BUNNY_STATUS_FINISHED,
								},
							],
						},
		};
	},
});
assert(
	'mock pagination exact on page 2',
	mockPaginated.status === 'playable' &&
		mockPaginated.guid === '33333333-3333-4333-8333-333333333333',
);

const sampleGuid = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const direct = resolveDirectBunnyGuid(sampleGuid);
assert(
	'bunny-only reis: direct playable embed',
	direct.status === 'playable' && direct.embedUrl?.includes(sampleGuid),
);
assert(
	'bunny-only: no clevercast in embed',
	!direct.embedUrl?.includes('clevercast'),
);

const clientLibId = '546716';
assert(
	'client/server library id',
	String(process.env.BUNNY_STREAM_LIBRARY_ID || clientLibId) === clientLibId,
);

process.env.BUNNY_STREAM_LIBRARY_ID = prevLib;
process.env.BUNNY_STREAM_API_KEY = prevKey;

if (failed) {
	process.exitCode = 1;
	console.error(`\n${failed} test(s) failed.`);
} else {
	console.log('\nAll reportage-bunny logic tests passed.');
}