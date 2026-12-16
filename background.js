// Colour Contrast Inspector: turns the inspector on and off, and keeps the
// toolbar badge in step with it.

const BADGE_COLOUR = "#9C0D38";
const TITLE_OFF = "Colour Contrast Inspector: click to turn on";
const TITLE_ON = "Colour Contrast Inspector is on: click or press Esc to turn off";
const TITLE_CANT_RUN = "Colour Contrast Inspector can't run on this page";

chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOUR });
chrome.action.setBadgeTextColor?.({ color: "#FFFFFF" });

// Runs in every frame of the tab the extension can access. If that fails as a
// whole (for example a frame from another site refuses), runs in the main frame only.
const runInFrames = async (tabId, injection) => {
  try {
    return await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, ...injection });
  } catch {
    return chrome.scripting.executeScript({ target: { tabId }, ...injection });
  }
};

// Asks the page itself, so the answer is right even after the service worker
// has been restarted or the page has navigated.
const isActive = async (tabId) => {
  try {
    const [main] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => Boolean(window.__contrastInspector?.active)
    });
    return main?.result === true;
  } catch {
    return false;
  }
};

const showState = (tabId, on) =>
  Promise.all([
    chrome.action.setBadgeText({ tabId, text: on ? "ON" : "" }),
    chrome.action.setTitle({ tabId, title: on ? TITLE_ON : TITLE_OFF })
  ]);

const setActive = async (tabId, on) => {
  if (on) await runInFrames(tabId, { files: ["content.js"] });
  await runInFrames(tabId, {
    func: (value) => window.__contrastInspector?.setActive(value),
    args: [on]
  });
  await showState(tabId, on);
};

const toggle = async (tab) => {
  try {
    await setActive(tab.id, !(await isActive(tab.id)));
  } catch {
    // chrome:// pages, the Chrome Web Store and similar pages don't allow extensions.
    await chrome.action.setBadgeText({ tabId: tab.id, text: "" });
    await chrome.action.setTitle({ tabId: tab.id, title: TITLE_CANT_RUN });
  }
};

// Toolbar icon or keyboard shortcut (the _execute_action command).
chrome.action.onClicked.addListener(toggle);

// Esc pressed in a page: turn it off in every frame.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === "colour-contrast-inspector:stop" && sender.tab) {
    setActive(sender.tab.id, false).catch(() => showState(sender.tab.id, false));
  }
});

// The badge and title set for a tab stay when it navigates, but the page's
// inspector doesn't: clear the badge to match, and drop a "can't run" title
// left over from the previous page.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (!changeInfo.status) return;
  const [badge, title] = await Promise.all([
    chrome.action.getBadgeText({ tabId }),
    chrome.action.getTitle({ tabId })
  ]);
  if (badge === "ON" ? !(await isActive(tabId)) : title === TITLE_CANT_RUN) await showState(tabId, false);
});
