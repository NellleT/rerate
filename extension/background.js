// The UI lives in a full tab, not a popup: a popup closes as soon as it loses
// focus, which would kill a transfer that takes a few minutes.
const openApp = () => chrome.tabs.create({ url: chrome.runtime.getURL('app.html') });

chrome.action.onClicked.addListener(openApp);

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') openApp();
});
