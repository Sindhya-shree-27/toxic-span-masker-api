const DEBOUNCE_MS = 1100;
const timers = new WeakMap();
const lastProcessedText = new WeakMap();
const observedElements = new WeakSet();

function isEditableElement(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
  if (el.tagName === "TEXTAREA") return !el.disabled && !el.readOnly;
  if (el.tagName === "INPUT") {
    const type = (el.type || "text").toLowerCase();
    const allowed = ["text", "search", "url", "email", "tel"];
    return allowed.includes(type) && !el.disabled && !el.readOnly;
  }
  return Boolean(el.isContentEditable || el.getAttribute("contenteditable") === "true");
}

function findEditableTarget(event) {
  const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
  for (const node of path) {
    let curr = node && node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    while (curr && curr !== document.body && curr !== document.documentElement) {
      if (isEditableElement(curr)) return curr;
      curr = curr.parentElement;
    }
  }
  return null;
}

function getElementText(el) {
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    return el.value;
  }
  return el.innerText;
}

function getCaretOffset(el) {
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    return typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
  }

  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return getElementText(el).length;
  }

  const range = selection.getRangeAt(0);
  if (!el.contains(range.endContainer)) {
    return getElementText(el).length;
  }

  const preRange = document.createRange();
  preRange.selectNodeContents(el);
  preRange.setEnd(range.endContainer, range.endOffset);
  return preRange.toString().length;
}

function restoreCaret(el, offset) {
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    el.focus();
    const safePos = Math.max(0, Math.min(offset, el.value.length));
    try {
      el.setSelectionRange(safePos, safePos);
    } catch (_) {}
    return;
  }

  el.focus();
  const selection = window.getSelection();
  if (!selection) return;

  const range = document.createRange();
  let remaining = Math.max(0, offset);
  let placed = false;

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  let textNode;
  while ((textNode = walker.nextNode())) {
    const len = textNode.nodeValue ? textNode.nodeValue.length : 0;
    if (remaining <= len) {
      range.setStart(textNode, remaining);
      range.collapse(true);
      placed = true;
      break;
    }
    remaining -= len;
  }

  if (!placed) {
    range.selectNodeContents(el);
    range.collapse(false);
  }

  selection.removeAllRanges();
  selection.addRange(range);
}

function setElementTextPreservingCaret(el, maskedText) {
  const currentText = getElementText(el);
  if (currentText === maskedText) return;

  const savedOffset = getCaretOffset(el);
  const wasAtEnd = savedOffset >= currentText.length;
  const targetOffset = wasAtEnd ? maskedText.length : savedOffset;

  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    el.value = maskedText;
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    restoreCaret(el, targetOffset);
    return;
  }

  el.dataset.toxicMaskUpdating = "true";

  if (location.hostname.includes("reddit.com")) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    const firstTextNode = walker.nextNode();
    if (firstTextNode) {
      firstTextNode.nodeValue = maskedText;
      let extra = walker.nextNode();
      while (extra) {
        const next = walker.nextNode();
        extra.nodeValue = "";
        extra = next;
      }
    } else {
      el.textContent = maskedText;
    }
    el.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        composed: true,
        inputType: "insertReplacementText",
        data: maskedText,
      })
    );
  } else {
    el.innerText = maskedText;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  restoreCaret(el, targetOffset);

  setTimeout(() => {
    delete el.dataset.toxicMaskUpdating;
  }, 80);
}

function requestMask(text) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "MASK_TEXT", text }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message || "Runtime messaging error"));
        return;
      }
      if (!response) {
        reject(new Error("Empty response from background service worker"));
        return;
      }
      if (response.ok === false) {
        reject(new Error(response.error || "Background masking failed"));
        return;
      }
      const masked =
        typeof response.masked_text === "string"
          ? response.masked_text
          : typeof response.maskedText === "string"
          ? response.maskedText
          : typeof response.text === "string"
          ? response.text
          : null;

      if (masked === null) {
        reject(new Error("Missing masked text field in response"));
        return;
      }
      resolve(masked);
    });
  });
}

function attachObserverIfNeeded(el) {
  if (!el || observedElements.has(el)) return;
  observedElements.add(el);

  const observer = new MutationObserver(() => {
    if (el.dataset.toxicMaskUpdating === "true") return;
    scheduleMask(el);
  });
  observer.observe(el, { childList: true, subtree: true, characterData: true });
}

function scheduleMask(el) {
  if (!el || el.dataset.toxicMaskUpdating === "true") return;
  attachObserverIfNeeded(el);

  const existingTimer = timers.get(el);
  if (existingTimer) clearTimeout(existingTimer);

  const timerId = setTimeout(async () => {
    timers.delete(el);
    if (!el.isConnected || el.dataset.toxicMaskUpdating === "true") return;

    const currentText = getElementText(el);
    if (!currentText || !currentText.trim()) return;
    if (lastProcessedText.get(el) === currentText) return;

    try {
      const maskedText = await requestMask(currentText);
      if (typeof maskedText === "string" && maskedText !== currentText) {
        lastProcessedText.set(el, maskedText);
        setElementTextPreservingCaret(el, maskedText);
      } else {
        lastProcessedText.set(el, currentText);
      }
    } catch (err) {
      console.error("Masking failed:", err && err.message ? err.message : String(err));
    }
  }, DEBOUNCE_MS);

  timers.set(el, timerId);
}

for (const eventName of ["input", "beforeinput", "keyup"]) {
  document.addEventListener(
    eventName,
    (event) => {
      const target = findEditableTarget(event);
      if (!target || target.dataset.toxicMaskUpdating === "true") return;
      scheduleMask(target);
    },
    true
  );
}