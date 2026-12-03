import { useEffect, useState } from 'react';
import {
	buildBunnyEmbedUrl,
	buildClevercastEmbedUrl,
	isBunnyVideoGuid,
} from '../lib/reportageVideoIds';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';
const LOOKUP_TIMEOUT_MS = 4200;

function ReportageIframe({ embedUrl, title }) {
	return (
		<iframe
			src={embedUrl}
			className="absolute inset-0 w-full h-full"
			allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
			allowFullScreen
			referrerPolicy="strict-origin-when-cross-origin"
			title={title}
			loading="lazy"
		/>
	);
}

/**
 * @param {{ accountId?: string, itemId?: string, index: number }} props
 */
const ReportagePlayer = ({ accountId = 'VzaPKg', itemId = '', index }) => {
	const trimmedId = String(itemId || '').trim();
	const title = `Reportage Video ${index + 1}`;

	const isBunny = isBunnyVideoGuid(trimmedId);
	const [provider, setProvider] = useState(() => (isBunny ? 'bunny' : 'loading'));
	const [embedUrl, setEmbedUrl] = useState(() =>
		isBunny ? buildBunnyEmbedUrl(trimmedId) : '',
	);

	useEffect(() => {
		if (!trimmedId || isBunnyVideoGuid(trimmedId)) {
			return undefined;
		}

		let cancelled = false;
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

		(async () => {
			try {
				const q = new URLSearchParams({ clevercastItemId: trimmedId });
				const res = await fetch(`${API_BASE}/api/reportage-bunny?${q}`, {
					signal: controller.signal,
				});
				const data = await res.json().catch(() => ({}));
				if (cancelled) return;
				if (data?.status === 'playable' && data.embedUrl) {
					setEmbedUrl(data.embedUrl);
					setProvider('bunny');
					return;
				}
				setEmbedUrl(buildClevercastEmbedUrl(accountId, trimmedId));
				setProvider('clevercast');
			} catch {
				if (!cancelled) {
					setEmbedUrl(buildClevercastEmbedUrl(accountId, trimmedId));
					setProvider('clevercast');
				}
			} finally {
				clearTimeout(timeout);
			}
		})();

		return () => {
			cancelled = true;
			controller.abort();
			clearTimeout(timeout);
		};
	}, [accountId, trimmedId]);

	if (!trimmedId) {
		return null;
	}

	if (provider === 'loading') {
		return (
			<div
				className="absolute inset-0 flex items-center justify-center bg-gray-500 text-white text-sm"
				aria-busy="true"
			>
				Even geduld…
			</div>
		);
	}

	return <ReportageIframe embedUrl={embedUrl} title={title} />;
};

export default ReportagePlayer;