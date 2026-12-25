import type { TabInfo } from './types';

export function requireCapturableTab(
  tab: TabInfo | undefined,
  expectedId: number,
): TabInfo {
  if (!tab || tab.id !== expectedId)
    throw new Error(
      'The active tab changed. Reopen the popup on the tab you want to record.',
    );
  // activeTab withholds URLs on restricted pages and after its grant expires.
  // Refuse unknown origins instead of adding broad tabs/host permissions to identify them.
  if (!tab.url)
    throw new Error(
      'Tab access is unavailable. Open a regular website and click the Tab Recorder toolbar icon again. Chrome pages and other restricted pages cannot be recorded.',
    );
  if (
    !/^https?:\/\//i.test(tab.url) ||
    /^https:\/\/(chromewebstore.google.com|chrome.google.com\/webstore)(\/|$)/i.test(
      tab.url,
    )
  )
    throw new Error('Chrome does not allow tab audio capture on this page.');
  return tab;
}
