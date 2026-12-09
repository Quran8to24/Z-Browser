const form = document.getElementById("proxy-form");
const address = document.getElementById("proxy-address");
const searchEngine = document.getElementById("search-engine");
const status = document.getElementById("browser-status");
const clearSessionButton = document.getElementById("clear-session");
const saveSignInsButton = document.getElementById("save-sign-ins");
const browserTabs = document.getElementById("browser-tabs");
const newTabButton = document.getElementById("new-tab");
const frameWrapper = document.getElementById("frame-wrapper");
const errorPanel = document.getElementById("error-panel");
const errorTitle = document.getElementById("error-title");
const toggleSearchButton = document.getElementById("toggle-search");
const backButton = document.getElementById("browser-back");
const forwardButton = document.getElementById("browser-forward");
const reloadButton = document.getElementById("browser-reload");

const uiChromeSelectors = [".topbar", ".controls", ".footer"];

function setUiHidden(hidden, doc = document, toggleBtn = toggleSearchButton) {
  uiChromeSelectors.forEach((selector) => {
    const el = doc.querySelector(selector);

    if (el) {
      el.style.display = hidden ? "none" : "";
    }
  });

  if (toggleBtn) {
    toggleBtn.textContent = hidden ? "Show UI" : "Hide UI";
  }
}

let controller;
let activeTab;
const tabs = [];

function getSearchEngineHome(engine) {
  return engine === "google"
    ? "https://www.google.com/"
    : "https://duckduckgo.com/";
}

function shouldKeepSearchEmpty(value) {
  try {
    const url = new URL(value);

    const isSearchHome =
      (url.hostname === "duckduckgo.com" ||
        url.hostname === "www.duckduckgo.com" ||
        url.hostname === "google.com" ||
        url.hostname === "www.google.com") &&
      (url.pathname === "/" || url.pathname === "") &&
      !url.searchParams.has("q");

    return isSearchHome;
  } catch {
    return false;
  }
}

function updateNavigationButtons() {
  const history = activeTab?.history ?? [];
  const index = activeTab?.historyIndex ?? -1;
  backButton.disabled = index <= 0;
  forwardButton.disabled = index < 0 || index >= history.length - 1;
  reloadButton.disabled = !activeTab;
}

function rememberNavigation(tab, url) {
  if (tab.pendingHistoryIndex !== null) {
    tab.history[tab.pendingHistoryIndex] = url;
    tab.historyIndex = tab.pendingHistoryIndex;
    tab.pendingHistoryIndex = null;
  } else if (tab.history[tab.historyIndex] !== url) {
    tab.history.splice(tab.historyIndex + 1);
    tab.history.push(url);
    tab.historyIndex = tab.history.length - 1;
  }

  if (tab === activeTab) {
    updateNavigationButtons();
  }
}

function updateTabTitle(url, titleElement) {
  try {
    titleElement.textContent = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    titleElement.textContent = "New tab";
  }
}

function createPopupRedirectPlugin(getFrame) {
  const PluginBase = window.$scramjetController.ManagedPlugin;

  return new class extends PluginBase {
    constructor() {
      super("same-frame-popup", []);
    }

    install(frame) {
      super.install(frame);

      this.tap(frame.hooks.init.post, (context) => {
        const frameWindow = context.window;

        frameWindow.open = (value) => {
          if (value) {
            try {
              const destination = new URL(
                String(value),
                frameWindow.location.href
              ).href;

              const target = getTarget(destination);

              if (target) {
                getFrame()?.go(target);
              }
            } catch {
              // Ignore invalid popup URLs
            }
          }

          return frameWindow;
        };
      });
    }
  }();
}

function createSameFrameLinkPlugin(getFrame, setStatus) {
  const PluginBase = window.$scramjetController.ManagedPlugin;

  return new class extends PluginBase {
    constructor() {
      super("same-frame-links", ["event-handler"]);
    }

    install(frame) {
      super.install(frame);

      this.tap(frame.hooks.init.post, (context) => {
        const eventHandler = frame.plugins.find(
          (plugin) => plugin.name === "event-handler"
        );

        if (!eventHandler) {
          throw new Error("The event handler plugin is required for link routing");
        }

        const handleLink = (event) => {
          if (
            (event.type === "click" && event.button !== 0) ||
            (event.type === "auxclick" && event.button !== 1)
          ) {
            return;
          }

          const anchor = event.composedPath().find(
            (node) => node?.nodeType === 1 && node.localName === "a"
          );

          if (!anchor) {
            return;
          }

          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();

          const target = getTarget(anchor.href);

          if (!target) {
            setStatus("Only HTTP and HTTPS links can be opened in the browser");
            return;
          }

          getFrame()?.go(target);
        };

        eventHandler.addEventListener(
          context.window.document,
          "click",
          handleLink
        );
        eventHandler.addEventListener(
          context.window.document,
          "auxclick",
          handleLink
        );
      });
    }
  }();
}

function createStayOnPagePlugins(getFrame, onUrlChange, setStatus) {
  const eventHandler = new $scramjetUtils.EventHandlerPlugin();

  return [
    eventHandler,
    createSameFrameLinkPlugin(getFrame, setStatus),
    createPopupRedirectPlugin(getFrame),
    new $scramjetUtils.UrlWatcherPlugin(onUrlChange),
  ];
}

let controllerPromise;

async function initialize() {
  if (!controller) {
    controllerPromise ??= initBootstrap();
    controller = await controllerPromise;
  }
}

function activateTab(tab) {
  activeTab = tab;

  tabs.forEach((item) => {
    item.frame.hidden = item !== tab;
    item.button.setAttribute("aria-selected", String(item === tab));
    item.container.classList.toggle("active", item === tab);
  });

  address.value =
    tab.url && !shouldKeepSearchEmpty(tab.url) ? tab.url : "";
  status.textContent = tab.status;
  errorPanel.hidden = !tab.errorMessage;
  if (tab.errorMessage) {
    errorTitle.textContent = tab.errorMessage;
  }
  updateNavigationButtons();
}

async function createTab(initialUrl = getSearchEngineHome(searchEngine.value)) {
  await initialize();

  const frame = document.createElement("iframe");
  frame.className = "proxy-frame";
  frame.title = "Proxied website";
  frame.allow =
    "accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gamepad; gyroscope; picture-in-picture; web-share";
  frame.allowFullscreen = true;
  frame.hidden = true;

  const container = document.createElement("div");
  container.className = "browser-tab-item";
  container.setAttribute("role", "presentation");

  const button = document.createElement("button");
  button.className = "browser-tab";
  button.type = "button";
  button.setAttribute("role", "tab");
  button.setAttribute("aria-selected", "false");
  button.innerHTML =
    '<span class="tab-favicon" aria-hidden="true">O</span><span class="tab-title">New tab</span>';
  button.addEventListener("click", () => activateTab(tab));

  const closeButton = document.createElement("button");
  closeButton.className = "tab-close-button";
  closeButton.type = "button";
  closeButton.textContent = "×";
  closeButton.title = "Close tab";
  closeButton.setAttribute("aria-label", "Close tab");

  const tab = {
    frame,
    container,
    button,
    titleElement: button.querySelector(".tab-title"),
    url: "",
    status: "Starting…",
    errorMessage: "",
    history: [],
    historyIndex: -1,
    pendingHistoryIndex: null,
  };

  closeButton.addEventListener("click", (event) => {
    event.stopPropagation();
    closeTab(tab).catch((error) => {
      status.textContent = "Could not close tab";
      console.error("Failed to close proxy tab:", error);
    });
  });

  container.append(button, closeButton);
  tabs.push(tab);
  browserTabs.append(container);
  frameWrapper.prepend(frame);

  const onUrlChange = (url) => {
    tab.url = url;
    tab.errorMessage = "";
    tab.status = "Connected";
    rememberNavigation(tab, url);
    updateTabTitle(url, tab.titleElement);

    if (tab === activeTab) {
      address.value = shouldKeepSearchEmpty(url) ? "" : url;
      status.textContent = tab.status;
      errorPanel.hidden = true;
    }
  };

  tab.frameController = controller.createFrame(frame, {
    plugins: createStayOnPagePlugins(
      () => tab.frameController,
      onUrlChange,
      (message) => {
        tab.status = message;
        if (tab === activeTab) {
          status.textContent = message;
        }
      }
    ),
  });

  activateTab(tab);
  await navigate(initialUrl, tab);
  address.focus();
  address.select();
}

async function closeTab(tab) {
  if (tabs.length === 1) {
    window.close();
    if (!window.closed) {
      status.textContent =
        "Your browser blocked closing this window. Close it using the browser controls.";
    }
    return;
  }

  const index = tabs.indexOf(tab);
  if (index === -1) {
    return;
  }

  const wasActive = tab === activeTab;
  tabs.splice(index, 1);
  tab.container.remove();
  tab.frame.remove();

  if (wasActive) {
    const nextTab = tabs[Math.max(0, index - 1)];
    activateTab(nextTab);
    nextTab.button.focus();
  }
}

function getTarget(value, engine = searchEngine.value) {
  const input = value.trim();

  if (!input) {
    return null;
  }

  let target = input;

  if (!/^[a-z][a-z\d+.-]*:/i.test(target)) {
    target =
      /^(localhost(?::\d+)?|(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:\/.*)?)$/i.test(
        target
      )
        ? `https://${target}`
        : engine === "google"
          ? `https://www.google.com/search?q=${encodeURIComponent(target)}`
          : `${getSearchEngineHome(engine)}?q=${encodeURIComponent(target)}`;
  }

  try {
    const parsed = new URL(target);

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    return parsed.href;
  } catch {
    return null;
  }
}

function clearBrowserState() {
  try {
    window.localStorage.clear();
  } catch {
    // Ignore storage access errors.
  }

  try {
    window.sessionStorage.clear();
  } catch {
    // Ignore storage access errors.
  }
}

async function clearProxyCookies() {
  if (!controller) {
    throw new Error("The proxy is still starting");
  }

  controller.cookieJar.clear();
  await controller.persistCookies();
  await controller.propagateCookieSync([], { clear: true });
}

async function saveProxySignIns(button, statusElement) {
  if (!controller) {
    statusElement.textContent = "The proxy is still starting";
    return;
  }

  button.disabled = true;
  statusElement.textContent = "Saving sign-ins…";

  try {
    await controller.persistCookies();
    const storageProtected = await navigator.storage?.persist?.();

    statusElement.textContent = storageProtected
      ? "Sign-ins saved; browser storage protection enabled"
      : "Sign-ins saved; browser may still clear site data";
  } catch (error) {
    statusElement.textContent = "Could not save sign-ins";
    console.error("Failed to save proxy sign-ins:", error);
  } finally {
    button.disabled = false;
  }
}

async function navigate(value, tab = activeTab) {
  const target = getTarget(value, searchEngine.value);

  if (!target) {
    if (tab === activeTab) {
      status.textContent = "Enter a valid HTTP or HTTPS address";
    }
    return;
  }

  if (!tab) {
    status.textContent = "The proxy is still starting";
    return;
  }

  try {
    tab.status = "Connecting…";
    tab.errorMessage = "";
    if (tab === activeTab) {
      status.textContent = tab.status;
      errorPanel.hidden = true;
    }

    if (tab === activeTab) {
      address.value = shouldKeepSearchEmpty(target) ? "" : target;
    }

    await tab.frameController.go(target);
    tab.url = target;
    rememberNavigation(tab, target);
    updateTabTitle(target, tab.titleElement);

    tab.status = "Connected";
    if (tab === activeTab) {
      status.textContent = tab.status;
    }
  } catch (error) {
    tab.status = "Could not connect";
    tab.errorMessage =
      error instanceof Error
        ? error.message
        : "This page could not be opened.";

    if (tab === activeTab) {
      status.textContent = tab.status;
      errorTitle.textContent = tab.errorMessage;
      errorPanel.hidden = false;
    }
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  navigate(address.value);
});

backButton.addEventListener("click", () => {
  if (activeTab?.historyIndex > 0) {
    activeTab.pendingHistoryIndex = activeTab.historyIndex - 1;
    activeTab.frameController.back();
  }
});

forwardButton.addEventListener("click", () => {
  if (
    activeTab &&
    activeTab.historyIndex < activeTab.history.length - 1
  ) {
    activeTab.pendingHistoryIndex = activeTab.historyIndex + 1;
    activeTab.frameController.forward();
  }
});

reloadButton.addEventListener("click", () => {
  activeTab?.frameController.reload();
});

newTabButton.addEventListener("click", () => {
  createTab().catch((error) => {
    status.textContent = "Could not open a new tab";
    console.error("Failed to create a proxy tab:", error);
  });
});

toggleSearchButton.addEventListener("click", () => {
  const currentlyHidden =
    document.querySelector(".topbar")?.style.display === "none";

  setUiHidden(!currentlyHidden);
});

saveSignInsButton.addEventListener("click", () => {
  saveProxySignIns(saveSignInsButton, status);
});

clearSessionButton.addEventListener("click", async () => {
  const confirmed = window.confirm(
    "Clear cookies and saved data for sites opened through this proxy? This will sign you out of those sites in the proxy."
  );

  if (!confirmed) {
    return;
  }

  clearSessionButton.disabled = true;
  status.textContent = "Clearing saved session…";

  try {
    await clearProxyCookies();
    clearBrowserState();

    const response = await fetch("/api/reset", {
      method: "POST",
    });

    if (!response.ok) {
      throw new Error("Reset request failed");
    }

    window.location.replace("/");
  } catch (error) {
    clearSessionButton.disabled = false;
    status.textContent = "Could not clear saved session";
    console.error("Failed to clear proxy session:", error);
  }
});

createTab().catch((error) => {
  status.textContent = "Could not start the proxy";
  console.error("Failed to start the proxy:", error);
});
