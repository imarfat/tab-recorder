import { useState } from 'react';
import { Icon } from './common';

export function SiteIcon({ pageUrl }: { pageUrl?: string }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading',
  );
  let source: string | undefined;
  if (pageUrl && /^https?:\/\//i.test(pageUrl)) {
    // Chrome serves its favicon cache from the extension origin; never fetch a site's image directly.
    const cached = new URL(chrome.runtime.getURL('_favicon/'));
    cached.searchParams.set('pageUrl', pageUrl);
    cached.searchParams.set('size', '32');
    source = cached.href;
  }
  return (
    <span className="tab-icon" aria-hidden="true">
      {status !== 'ready' && <Icon name="tab" />}
      {source && status !== 'failed' && (
        <img
          className="site-favicon"
          src={source}
          width={20}
          height={20}
          alt=""
          style={{ visibility: status === 'ready' ? 'visible' : 'hidden' }}
          onLoad={() => setStatus('ready')}
          onError={() => setStatus('failed')}
        />
      )}
    </span>
  );
}
