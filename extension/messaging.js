/** Shared tab messaging for the service worker (importScripts). */
function sendTabMessageTopFrame(tabId, message) {
  return new Promise((resolve) => {
    chrome.webNavigation.getAllFrames({ tabId }, (frames) => {
      void chrome.runtime.lastError;
      const main = frames?.find((f) => f.frameId === 0) ?? frames?.[0];
      if (!main) {
        resolve(false);
        return;
      }
      chrome.tabs.sendMessage(tabId, message, { frameId: main.frameId }, () => {
        void chrome.runtime.lastError;
        resolve(true);
      });
    });
  });
}
