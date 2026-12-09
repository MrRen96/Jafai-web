"use strict";

const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const messages = document.querySelector("#messages");
const sendButton = form.querySelector(".send-button");
const attachButton = document.querySelector("#attach-image");
const imageFile = document.querySelector("#image-file");
const imageAttachment = document.querySelector("#image-attachment");
const imagePreview = document.querySelector("#image-preview");
const imageName = document.querySelector("#image-name");
const imageStatus = document.querySelector("#image-status");
const documentAttachment = document.querySelector("#document-attachment");
const documentName = document.querySelector("#document-name");
const documentKind = document.querySelector("#document-kind");
let pendingImage = null;
let pendingDocument = null;
let imageReadVersion = 0;
let documentReadVersion = 0;
let isReadingImage = false;
let isReadingDocument = false;
const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_DOCUMENT_CHARS = 120000;

function validImage(data) {
  return typeof data === "string" && data.length <= 1400000
    && /^data:image\/(jpeg|png|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data);
}

function cleanDocumentText(value) {
  let text = String(value || "")
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length > MAX_DOCUMENT_CHARS) {
    const marker = `\n\n[Document truncated at ${MAX_DOCUMENT_CHARS.toLocaleString("en-NZ")} characters.]`;
    text = `${text.slice(0, MAX_DOCUMENT_CHARS - marker.length)}${marker}`;
  }
  return text;
}

async function extractPdfText(file) {
  const pdfjs = await import("./vendor/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", window.location.href).href;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageText = content.items.map((item) => item.str || "").join(" ");
      if (pageText.trim()) pages.push(pageText);
    }
  } finally {
    await pdf.destroy().catch(() => {});
  }
  return pages.join("\n\n");
}

async function extractDocxText(file) {
  if (!window.mammoth) throw new Error("The DOCX reader did not load. Refresh and try again.");
  const result = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return result.value || "";
}

async function extractDocument(file) {
  const name = String(file.name || "document");
  const lower = name.toLowerCase();
  if (lower.endsWith(".docx")) {
    const text = cleanDocumentText(await extractDocxText(file));
    if (!text) throw new Error("No readable text was found in that Word document.");
    return { name, kind: "DOCX", text };
  }
  if (lower.endsWith(".pdf")) {
    const text = cleanDocumentText(await extractPdfText(file));
    if (!text) throw new Error("No selectable text was found. Scanned PDFs need OCR first.");
    return { name, kind: "PDF", text };
  }
  if (lower.endsWith(".doc")) throw new Error("Legacy .doc files are not supported. Save it as .docx first.");
  throw new Error("Attach an image, PDF or .docx document.");
}

function parsePatternProtocol(text) {
  if (!/\bpattern\s+protocol\b/i.test(String(text || ""))) return null;
  const match = /\bpattern\s+protocol\b\s*(?:last\s*)?(\d{1,3})?/i.exec(String(text));
  const count = Number(match?.[1]);
  return { count: Number.isFinite(count) && count > 0 ? Math.min(100, count) : 10 };
}

function isPdfRequest(text) {
  const value = String(text || "").trim();
  if (!value) return false;
  if (/^(?:how|what|why|when|where|who|can you explain|explain)\b/i.test(value) && /\bpdf\b/i.test(value)) return false;
  return /\b(?:(?:make|create|generate|build|produce|write)\s+(?:me\s+)?(?:a\s+)?(?:\w+\s+){0,3}pdf\b|(?:give|send|hand)\s+(?:me\s+)?(?:a\s+|the\s+)?(?:\w+\s+){0,3}pdf\b|(?:i\s+(?:need|want)\s+(?:a\s+)?(?:\w+\s+){0,3}pdf)\b|(?:export|save|turn|convert)\s+(?:this|that|the\s+chat|our\s+conversation|it)\s+(?:to|into|as)\s+(?:a\s+)?pdf\b|(?:save|export)\s+(?:this|that|it|the\s+chat|our\s+conversation)?\s*(?:as|to)\s+(?:a\s+)?pdf\b|pdf\s+version\b|as\s+a\s+pdf\b)/i.test(value);
}

function pdfTitleFor(text, content = "") {
  const value = String(text || "");
  const named = /\b(?:called|named|titled)\s+["“]?(.+?)["”]?(?:[.!?]|$)/i.exec(value);
  if (named) return named[1].replace(/["“”]/g, "").trim().slice(0, 100) || "Jafai Document";
  const about = /\bpdf\s+(?:about|on|of)\s+(.+)$/i.exec(value);
  if (about) return about[1].replace(/[.!?]+$/g, "").trim().slice(0, 100) || "Jafai Document";
  const heading = /^#{1,2}\s+(.+)$/m.exec(String(content || ""));
  if (heading) return heading[1].replace(/[*_`]/g, "").trim().slice(0, 100) || "Jafai Document";
  return "Jafai Document";
}

function printEscape(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function printMarkdown(markdown) {
  const lines = String(markdown || "")
    .replace(/\r\n/g, "\n")
    .replace(/[\u2013\u2014]/g, ", ")
    .split("\n");
  const html = [];
  let list = null;
  let inCode = false;
  const closeList = () => {
    if (list) {
      html.push(`</${list}>`);
      list = null;
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^```/.test(line.trim())) {
      closeList();
      html.push(inCode ? "</code></pre>" : "<pre><code>");
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      html.push(`${printEscape(raw)}\n`);
      continue;
    }
    if (!line.trim()) {
      closeList();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${printEscape(heading[2].replace(/[*_`]/g, ""))}</h${level}>`);
      continue;
    }
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
    if (bullet) {
      if (list !== "ul") {
        closeList();
        list = "ul";
        html.push("<ul>");
      }
      html.push(`<li>${printEscape(bullet[1])}</li>`);
      continue;
    }
    const numbered = /^\s*\d+[.)]\s+(.+)$/.exec(line);
    if (numbered) {
      if (list !== "ol") {
        closeList();
        list = "ol";
        html.push("<ol>");
      }
      html.push(`<li>${printEscape(numbered[1])}</li>`);
      continue;
    }
    closeList();
    if (/^>\s?/.test(line)) {
      html.push(`<blockquote>${printEscape(line.replace(/^>\s?/, ""))}</blockquote>`);
    } else if (/^---+$/.test(line.trim())) {
      html.push("<hr>");
    } else {
      html.push(`<p>${printEscape(line).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`(.+?)`/g, "<code>$1</code>")}</p>`);
    }
  }
  closeList();
  if (inCode) html.push("</code></pre>");
  return html.join("\n");
}

function printDocument(markdown, title = "Jafai Document") {
  const safeTitle = printEscape(title || "Jafai Document");
  const body = printMarkdown(markdown);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${safeTitle}</title>
<style>
  @page { size: A4; margin: 2.2cm 2.2cm 2.4cm; @bottom-left { content: "JAFAI / THE OBSERVER"; font: 8pt "Segoe UI", sans-serif; color: #8A94A3; } @bottom-right { content: "PAGE " counter(page); font: 8pt "Segoe UI", sans-serif; color: #8A94A3; } }
  @page:first { @bottom-left { content: ""; } @bottom-right { content: ""; } }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #FFFFFF; color: #1A1A1A; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; font-size: 10.5pt; line-height: 1.55; }
  .cover { min-height: 24cm; page-break-after: always; padding-top: 4.2cm; }
  .eyebrow { margin: 0 0 7px; color: #B8860B; font-size: 9pt; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; }
  .rule { width: 100%; height: 1px; margin: 0 0 24px; background: #B8860B; }
  h1.title { margin: 0 0 18px; max-width: 15cm; color: #1B2A4A; font-size: 32pt; line-height: 1.15; font-weight: 700; }
  .subtitle { margin: 0 0 6px; color: #B8860B; font-size: 16pt; font-weight: 600; }
  .tagline { margin: 0 0 38px; color: #5A6675; font-size: 12.5pt; font-style: italic; }
  .author { margin: 0; color: #1B2A4A; font-size: 12pt; font-weight: 600; }
  h1 { margin: 22px 0 8px; color: #1B2A4A; font-size: 24pt; line-height: 1.2; page-break-after: avoid; }
  h2 { margin: 18px 0 6px; color: #B8860B; font-size: 16pt; line-height: 1.25; page-break-after: avoid; }
  h3 { margin: 14px 0 4px; color: #1B2A4A; font-size: 12pt; page-break-after: avoid; }
  p { margin: 0 0 8px; }
  ul, ol { margin: 0 0 10px 18px; padding: 0; }
  li { margin: 0 0 3px; }
  blockquote { margin: 10px 0; padding: 10px 12px; background: #F0F4F8; border-left: 4px solid #1B2A4A; color: #1A1A1A; page-break-inside: avoid; }
  pre { margin: 10px 0; padding: 10px; background: #F9F9F9; border: 1px solid #E5E7EB; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }
  code { font-family: "Cascadia Mono", "Consolas", monospace; font-size: 9pt; }
  hr { border: 0; border-top: 1px solid #D9DEE7; margin: 16px 0; }
  strong { font-weight: 700; }
  .body { page-break-before: auto; }
  a { color: #1B2A4A; text-decoration: underline; }
  @media print { .cover { break-after: page; } }
</style></head>
<body><section class="cover"><p class="eyebrow">JAFAI / DOCUMENT</p><div class="rule"></div><h1 class="title">${safeTitle}</h1><p class="subtitle">A Jafai public document</p><p class="tagline">Reasoned in the Jafai one-chat workspace.</p><p class="author">The Observer</p></section><main class="body">${body}</main></body></html>`;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:0;";
  frame.srcdoc = html;
  frame.onload = () => {
    setTimeout(() => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch {
        // The browser may block printing; the draft remains in the chat.
      }
      setTimeout(() => frame.remove(), 60000);
    }, 250);
  };
  document.body.append(frame);
}


function clearImage() {
  imageReadVersion++;
  isReadingImage = false;
  pendingImage = null;
  imageFile.value = "";
  imagePreview.src = "";
  imageAttachment.hidden = true;
  imageStatus.hidden = true;
}

function clearDocument() {
  documentReadVersion++;
  isReadingDocument = false;
  pendingDocument = null;
  if (documentAttachment) documentAttachment.hidden = true;
}

function clearAttachments() {
  clearImage();
  clearDocument();
}

attachButton.addEventListener("click", () => { imageFile.value = ""; imageFile.click(); });
document.querySelector("#remove-image").addEventListener("click", () => { clearImage(); updateComposer(); });
document.querySelector("#remove-document")?.addEventListener("click", () => { clearDocument(); updateComposer(); input.focus(); });
imageFile.addEventListener("change", async () => {
  const file = imageFile.files?.[0];
  if (!file || isSending) return;
  const imageType = ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(file.type);
  clearAttachments();
  if (imageType) {
    const version = imageReadVersion;
    try {
      if (!file.size || file.size > MAX_IMAGE_BYTES) throw new Error("Choose an image no larger than 1 MB.");
      isReadingImage = true;
      updateComposer();
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reader.onabort = () => reject(new Error("This image could not be read. Please select it again."));
        reader.readAsDataURL(file);
      });
      if (version !== imageReadVersion) return;
      if (!validImage(data)) throw new Error("This image could not be read. Please select it again.");
      pendingImage = data;
      imagePreview.src = data;
      imageName.textContent = file.name;
      imageAttachment.hidden = false;
    } catch (error) {
      if (version !== imageReadVersion) return;
      imageStatus.textContent = error.message;
      imageStatus.hidden = false;
    } finally {
      if (version === imageReadVersion) { isReadingImage = false; updateComposer(); }
    }
    return;
  }

  const version = documentReadVersion;
  try {
    if (!file.size || file.size > MAX_DOCUMENT_BYTES) throw new Error("Choose a PDF or DOCX no larger than 10 MB.");
    isReadingDocument = true;
    updateComposer();
    const extracted = await extractDocument(file);
    if (version !== documentReadVersion) return;
    pendingDocument = extracted;
    if (documentKind) documentKind.textContent = extracted.kind;
    if (documentName) documentName.textContent = extracted.name;
    if (documentAttachment) documentAttachment.hidden = false;
  } catch (error) {
    if (version !== documentReadVersion) return;
    imageStatus.textContent = error.message;
    imageStatus.hidden = false;
  } finally {
    if (version === documentReadVersion) { isReadingDocument = false; updateComposer(); }
  }
});
const dock = document.querySelector(".composer-dock");
const sessionList = document.querySelector("#session-list");
const sidebar = document.querySelector("#history-sidebar");
const sidebarToggle = document.querySelector("#sidebar-toggle");
const sidebarBackdrop = document.querySelector("#sidebar-backdrop");
const storageStatus = document.querySelector("#storage-status");
const exportButton = document.querySelector("#export-chat");
const importButton = document.querySelector("#import-chat");
const importFile = document.querySelector("#import-file");
const installButton = document.querySelector("#install-app");
const settingsToggle = document.querySelector("#settings-toggle");
const settingsDialog = document.querySelector("#settings-dialog");
const settingsClose = document.querySelector("#settings-close");
const installStatus = document.querySelector("#settings-install-status");
const messageMenu = document.querySelector("#message-menu");
const menuEdit = document.querySelector("#edit-message");
const toast = document.querySelector("#message-toast");
let menuTarget = null;
let toastTimer = null;
let actionEntries = [];
let editTarget = null;

function latestUser(message) {
  const session = sessions.find((item) => item.id === activeSessionId);
  return message?.role === "user" && session?.messages.filter((item) => item.role === "user").at(-1) === message;
}

async function copyMessage(message) {
  try {
    await navigator.clipboard.writeText(message.content);
    toast.textContent = "Copied";
  } catch {
    toast.textContent = "Copy unavailable. Select the text and use your browser's Copy command.";
  }
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2200);
}

function closeMessageMenu() {
  if (messageMenu.open) messageMenu.close();
  menuTarget = null;
}

document.querySelector("#copy-message").addEventListener("click", () => {
  const target = menuTarget;
  closeMessageMenu();
  if (target) void copyMessage(target.data);
});
menuEdit.addEventListener("click", () => {
  const target = menuTarget;
  closeMessageMenu();
  if (target) editMessage(target);
});
document.querySelector("#close-message-menu").addEventListener("click", closeMessageMenu);
messageMenu.addEventListener("close", () => { menuTarget = null; });
messageMenu.addEventListener("click", (event) => { if (event.target === messageMenu) closeMessageMenu(); });

function editMessage(entry) {
  if (!latestUser(entry.data)) return;
  stopResponse();
  const session = sessions.find((item) => item.id === activeSessionId);
  session.messages.splice(session.messages.indexOf(entry.data) + 1);
  clearAttachments();
  input.value = entry.data.content;
  if (entry.data.image) {
    pendingImage = entry.data.image;
    imagePreview.src = pendingImage;
    imageName.textContent = "Attached image";
    imageAttachment.hidden = false;
  }
  renderConversation();
  editTarget = entry.data;
  saveSessions();
  updateComposer();
  input.focus({ preventScroll: true });
}

function addMessageActions(article, body, data) {
  if (!data) return;
  const actions = document.createElement("div");
  actions.className = "message-actions";
  const copy = document.createElement("button");
  copy.className = "message-action";
  copy.type = "button";
  copy.textContent = "[ Copy ]";
  copy.addEventListener("click", () => { void copyMessage(data); });
  const edit = document.createElement("button");
  edit.className = "message-action";
  edit.type = "button";
  edit.textContent = "[ Edit ]";
  const entry = { article, body, actions, edit, copy, data };
  edit.hidden = !latestUser(data);
  edit.addEventListener("click", () => editMessage(entry));
  actions.append(copy, edit);
  article.append(actions);
  actionEntries.push(entry);
  let timer = null;
  let origin = null;
  const cancelHold = () => { clearTimeout(timer); timer = null; origin = null; };
  const openMenu = () => {
    cancelHold();
    if (!actionEntries.includes(entry)) return;
    menuTarget = entry;
    menuEdit.hidden = !latestUser(data);
    if (!messageMenu.open) messageMenu.showModal();
  };
  body.addEventListener("pointerdown", (event) => {
    cancelHold();
    if (!["touch", "pen"].includes(event.pointerType) || event.isPrimary === false) return;
    origin = { x: event.clientX, y: event.clientY };
    timer = setTimeout(openMenu, 550);
  });
  body.addEventListener("pointermove", (event) => {
    if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10) cancelHold();
  });
  for (const name of ["pointerup", "pointercancel", "pointerleave"]) body.addEventListener(name, cancelHold);
  body.addEventListener("contextmenu", (event) => {
    if (mobileLayout.matches || event.pointerType === "touch" || event.pointerType === "pen") { event.preventDefault(); openMenu(); }
  });
}
const standaloneMode = window.matchMedia("(display-mode: standalone)");
let deferredPrompt = null;
let installCompleted = false;

function updateInstallButton() {
  const visible = Boolean(deferredPrompt) && !installCompleted && !standaloneMode.matches && navigator.standalone !== true;
  installButton.classList.toggle("is-available", visible);
  installStatus.textContent = visible
    ? "Install JAFAI on this device."
    : installCompleted || standaloneMode.matches || navigator.standalone === true
      ? "JAFAI is already installed."
      : "Use your browser's install or Add to Home Screen menu if installation is not offered here.";
}

settingsToggle.addEventListener("click", () => {
  if (settingsDialog.open) return;
  updateInstallButton();
  settingsDialog.showModal();
  settingsToggle.setAttribute("aria-expanded", "true");
  settingsClose.focus();
});
settingsClose.addEventListener("click", () => settingsDialog.close());
settingsDialog.addEventListener("click", (event) => {
  if (event.target === settingsDialog) settingsDialog.close();
});
settingsDialog.addEventListener("close", () => {
  settingsToggle.setAttribute("aria-expanded", "false");
  (sidebarOpen ? settingsToggle : sidebarToggle).focus();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  if (installCompleted || standaloneMode.matches || navigator.standalone === true) return;
  deferredPrompt = event;
  updateInstallButton();
});

installButton.addEventListener("click", async () => {
  if (!deferredPrompt || installButton.disabled || standaloneMode.matches || navigator.standalone === true) return;
  const prompt = deferredPrompt;
  deferredPrompt = null; // A browser install event can only be used once.
  installButton.disabled = true;
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === "accepted") installCompleted = true;
  } catch {
    storageWarning("The install prompt could not open. Try your browser's install menu.");
  } finally {
    installButton.disabled = false;
    updateInstallButton();
  }
});

window.addEventListener("appinstalled", () => {
  installCompleted = true;
  deferredPrompt = null;
  updateInstallButton();
});
standaloneMode.addEventListener("change", () => {
  if (standaloneMode.matches) deferredPrompt = null;
  updateInstallButton();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => console.warn("[JAFAI] App shell could not be cached for offline use."));
  });
}
const mobileLayout = window.matchMedia("(max-width: 760px)");
const STORAGE_KEY = "jafai.chatSessions.v1";
const ACTIVE_KEY = "jafai.activeSession.v1";
const emptyState = document.querySelector("#empty-state").cloneNode(true);
let sessions = [];
let activeSessionId = null;
let currentRequest = null;
let saveTimer = null;
let storageReadable = true;
let isSending = false;
let isExporting = false;
let exchangeStart = null;
let viewportFrame = null;
let sidebarOpen = false;

function revealExchangeStart(behavior = "smooth") {
  const target = exchangeStart || messages.lastElementChild;
  target?.scrollIntoView({ block: "start", inline: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : behavior });
}

function revealLatestMessage() {
  if (!mobileLayout.matches) return;
  revealExchangeStart("instant");
}

function updateMobileViewport() {
  const style = document.documentElement.style;
  if (!mobileLayout.matches) {
    style.removeProperty("--mobile-viewport-height");
    style.removeProperty("--keyboard-inset");
    style.removeProperty("--mobile-viewport-offset");
    return;
  }
  const viewport = window.visualViewport;
  // Pinch zoom is not a keyboard resize; leave the user's zoom intact.
  if (viewport && viewport.scale !== 1) return;
  const height = viewport?.height || window.innerHeight;
  const inset = Math.max(0, window.innerHeight - height - (viewport?.offsetTop || 0));
  style.setProperty("--mobile-viewport-height", `${height}px`);
  style.setProperty("--keyboard-inset", `${inset}px`);
  style.setProperty("--mobile-viewport-offset", `${viewport?.offsetTop || 0}px`);
}

function handleMobileViewportChange() {
  if (!mobileLayout.matches || viewportFrame !== null) return;
  viewportFrame = requestAnimationFrame(() => {
    viewportFrame = null;
    updateMobileViewport();
    if (document.activeElement === input) revealLatestMessage();
  });
}

function storageWarning(text) {
  storageStatus.textContent = text;
  storageStatus.hidden = !text;
}

function loadSessions() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(stored)) throw new Error("Invalid history");
    const ids = new Set();
    sessions = stored.map((session) => {
      if (!session || typeof session.id !== "string" || !session.id || ids.has(session.id)
        || typeof session.title !== "string" || !Number.isFinite(Date.parse(session.timestamp))
        || !Array.isArray(session.messages)) throw new Error("Invalid session");
      ids.add(session.id);
      return {
        id: session.id, title: session.title, timestamp: session.timestamp,
        messages: session.messages.map((message) => {
          if (!message || !["user", "assistant"].includes(message.role)
            || typeof message.content !== "string" || !Number.isFinite(Date.parse(message.timestamp))) {
            throw new Error("Invalid message");
          }
          const interrupted = message.status === "streaming";
          return {
            role: message.role,
            ...(message.role === "user" && validImage(message.image) ? { image: message.image } : {}),
            content: interrupted ? `${message.content}${message.content ? "\n\n" : ""}Response interrupted. Send your message again to retry.` : message.content,
            timestamp: message.timestamp,
            status: interrupted ? "interrupted" : message.status === "error" || message.status === "interrupted" ? message.status : "complete",
          };
        }),
      };
    });
    const savedActive = localStorage.getItem(ACTIVE_KEY);
    activeSessionId = sessions.some((session) => session.id === savedActive)
      ? savedActive : savedActive === "" ? null : sessions[0]?.id || null;
  } catch {
    sessions = [];
    storageReadable = false;
    storageWarning("Saved history could not be read. Chats will stay in memory for this visit.");
  }
}

function saveSessions() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!storageReadable) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    localStorage.setItem(ACTIVE_KEY, activeSessionId || "");
    storageWarning("");
    return true;
  } catch {
    storageWarning("History could not be saved. Browser storage may be full or unavailable.");
    return false;
  }
}

function scheduleSave() {
  if (saveTimer === null) saveTimer = setTimeout(saveSessions, 200);
}

async function exportActiveChat() {
  if (!activeSessionId || isExporting) return;
  // Flush pending stream text before reading the saved snapshot for export.
  if ((saveTimer !== null || currentRequest) && !saveSessions()) return;
  isExporting = true;
  exportButton.disabled = true;
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    const session = Array.isArray(stored) ? stored.find((item) => item?.id === activeSessionId) : null;
    if (!session || !Array.isArray(session.messages)) throw new Error("No saved chat");
    const transcript = session.messages.map((message) => {
      if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") {
        throw new Error("Invalid saved message");
      }
      return message.content.trim() ? `${message.role === "user" ? "USER" : "JAFAI"}: ${message.content}` : "";
    }).filter(Boolean).join("\n\n");
    if (!transcript) throw new Error("Empty chat");

    const date = new Date(session.timestamp).toISOString().slice(0, 10);
    const title = String(session.title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
    const filename = `jafai-chat-${date}${title ? `-${title}` : ""}.txt`;
    const blob = new Blob([`${transcript}\n`], { type: "text/plain;charset=utf-8" });
    const userAgent = navigator.userAgent || "";
    // iPadOS can identify as a Mac when requesting desktop websites.
    const isIOS = !/Android/i.test(userAgent) && (/iPhone|iPad|iPod/i.test(userAgent)
      || (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1));
    if (isIOS && typeof navigator.share === "function" && typeof navigator.canShare === "function" && typeof File === "function") {
      const file = new File([blob], filename, { type: "text/plain" });
      try {
        if (navigator.canShare({ files: [file] })) {
          // Keep this in the click handler, before any other asynchronous work.
          await navigator.share({ files: [file], title: session.title || "JAFAI Chat" });
          return;
        }
      } catch (error) {
        // Dismissing the share sheet must not trigger an unwanted download.
        if (error.name === "AbortError") return;
        // Unsupported or blocked file sharing falls back to a local download.
      }
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.hidden = true;
    try {
      document.body.append(link);
      link.click();
    } finally {
      link.remove();
      // Allow the browser to start the download before releasing the Blob URL.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch {
    storageWarning("This saved chat could not be exported. Check that browser storage is available.");
  } finally {
    isExporting = false;
    updateComposer();
  }
}

function parseChatText(text) {
  const parsed = [];
  let current = null;
  for (const line of text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
    const label = /^(USER|JAFAI):[ \t]?(.*)$/.exec(line);
    if (label) {
      current = { role: label[1] === "USER" ? "user" : "assistant", lines: [label[2]] };
      parsed.push(current);
    } else if (current) {
      current.lines.push(line);
    } else if (line.trim()) {
      throw new Error("Choose a JAFAI export with USER: and JAFAI: message labels.");
    }
  }
  if (!parsed.length || parsed[0].role !== "user" || parsed.length > 1000) {
    throw new Error("Import needs a USER: message first and a maximum of 1,000 messages.");
  }
  const timestamp = new Date().toISOString();
  const restored = parsed.map((message) => ({
    role: message.role, content: message.lines.join("\n").trim(), timestamp, status: "complete",
  }));
  if (restored.some((message) => !message.content)) throw new Error("The chat contains an empty message.");
  if (restored.reduce((length, message) => length + message.content.length, 0) > 500000) {
    throw new Error("The chat is too large (maximum 500,000 characters).");
  }
  return restored;
}

async function importChat() {
  const file = importFile.files?.[0];
  if (!file || importButton.disabled) return;
  importButton.disabled = true;
  try {
    if (!/\.txt$/i.test(file.name) || file.size > 1024 * 1024) {
      throw new Error("Choose a .txt chat export smaller than 1 MB.");
    }
    const text = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("The file could not be read. Please try again."));
      reader.onabort = () => reject(new Error("File import was cancelled."));
      reader.readAsText(file, "UTF-8");
    });
    const restored = parseChatText(text);
    if (!storageReadable) throw new Error("Browser storage is unavailable. The chat could not be imported.");
    stopResponse();
    const previousActive = activeSessionId;
    const session = {
      id: crypto.randomUUID(), title: Array.from(restored[0].content).slice(0, 30).join(""),
      timestamp: new Date().toISOString(), messages: restored,
    };
    sessions.unshift(session);
    activeSessionId = session.id;
    if (!saveSessions()) {
      sessions.shift();
      activeSessionId = previousActive;
      renderConversation();
      updateComposer();
      throw new Error("Browser storage could not save the imported chat.");
    }
    selectSession(session.id);
  } catch (error) {
    storageWarning(`Import failed: ${error.message}`);
  } finally {
    importButton.disabled = false;
    importFile.value = "";
  }
}

function renderHistory() {
  sessionList.replaceChildren();
  if (!sessions.length) {
    const empty = document.createElement("p");
    empty.className = "history-empty";
    empty.textContent = "Your conversations will appear here.";
    sessionList.append(empty);
  }
  for (const session of sessions) {
    const row = document.createElement("div");
    row.className = `session-row${session.id === activeSessionId ? " is-active" : ""}`;
    const open = document.createElement("button");
    open.type = "button";
    open.className = "session-open";
    if (session.id === activeSessionId) open.setAttribute("aria-current", "true");
    const title = document.createElement("span");
    title.className = "session-title";
    title.textContent = session.title;
    const date = document.createElement("time");
    date.className = "session-date";
    date.dateTime = session.timestamp;
    date.textContent = new Date(session.timestamp).toLocaleDateString([], { month: "short", day: "numeric" });
    open.append(title, date);
    open.addEventListener("click", () => selectSession(session.id));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "session-delete";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Delete chat: ${session.title}`);
    remove.addEventListener("click", () => deleteSession(session.id));
    row.append(open, remove);
    sessionList.append(row);
  }
}

function renderConversation() {
  exchangeStart = null;
  editTarget = null;
  closeMessageMenu();
  actionEntries = [];
  messages.replaceChildren();
  const session = sessions.find((item) => item.id === activeSessionId);
  if (!session?.messages.length) messages.append(emptyState.cloneNode(true));
  for (const message of session?.messages || []) {
    const body = appendMessage(message.role === "user" ? "You" : "JAFAI", message.content, message.timestamp, message);
    if (message.role === "user" && validImage(message.image)) appendImage(body, message.image);
    if (message.role === "user" && message.document) appendDocument(body, message.document);
    if (["error", "interrupted"].includes(message.status)) body.classList.add("message-body--error");
  }
}

function stopResponse() {
  if (!currentRequest) return;
  const request = currentRequest;
  currentRequest = null;
  request.controller.abort();
  request.reply.content += `${request.reply.content ? "\n\n" : ""}Response stopped.`;
  request.reply.status = "interrupted";
  isSending = false;
  saveSessions();
  updateComposer();
}

function selectSession(id) {
  if (id !== null && !sessions.some((session) => session.id === id)) return;
  if (id !== activeSessionId) stopResponse();
  activeSessionId = id;
  clearAttachments();
  input.value = "";
  renderHistory();
  // Selecting the currently streaming chat must not detach its live bubble.
  if (!currentRequest) renderConversation();
  saveSessions();
  updateComposer();
  if (mobileLayout.matches) setSidebar(false);
  input.focus();
}

function deleteSession(id) {
  const wasActive = id === activeSessionId;
  if (wasActive) stopResponse();
  sessions = sessions.filter((session) => session.id !== id);
  if (wasActive) {
    clearAttachments();
    activeSessionId = sessions[0]?.id || null;
    input.value = "";
    renderConversation();
    updateComposer();
  }
  saveSessions();
  renderHistory();
  input.focus();
}

function setSidebar(open) {
  sidebarOpen = open;
  sidebar.classList.toggle("sidebar-closed", !open);
  sidebar.inert = !open;
  sidebar.setAttribute("aria-hidden", String(!open));
  sidebarBackdrop.hidden = !open || !mobileLayout.matches;
  document.querySelector(".app").inert = open && mobileLayout.matches;
  document.body.classList.toggle("sidebar-open", open);
  sidebarToggle.setAttribute("aria-expanded", String(open));
  if (open) document.querySelector("#sidebar-close").focus();
  else sidebarToggle.focus();
}

function updateComposer() {
  for (const entry of actionEntries) {
    entry.edit.hidden = !latestUser(entry.data);
    entry.copy.disabled = !entry.data.content.trim();
  }
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  sendButton.disabled = isSending || isReadingImage || isReadingDocument || (!input.value.trim() && !pendingImage && !pendingDocument);
  attachButton.disabled = isSending || isReadingImage || isReadingDocument;
  exportButton.disabled = isExporting || !sessions.some((session) => session.id === activeSessionId && session.messages.some((message) => message.content.trim()));
}

function appendImage(body, image) {
  const preview = document.createElement("img");
  preview.className = "message-image";
  preview.src = image;
  preview.alt = "Attached image";
  body.append(preview);
}

function renderAssistantBody(body, content) {
  const renderer = window.JafMarkdown;
  if (renderer && typeof renderer.renderMarkdown === "function") {
    body.classList.add("message-body--markdown");
    body.innerHTML = renderer.renderMarkdown(content);
    return true;
  }
  body.classList?.remove?.("message-body--markdown");
  if (!body.textContent) body.textContent = content;
  return false;
}

function appendDocument(body, attachment) {
  const note = document.createElement("p");
  note.className = "message-context";
  note.textContent = `${attachment.kind || "Document"}: ${attachment.name || "attached document"}`;
  body.append(note);
}

function appendMessage(author, content, timestamp = new Date().toISOString(), data = null) {
  const message = document.createElement("article");
  message.className = `message message--${author === "JAFAI" ? "assistant" : "user"}`;

  const meta = document.createElement("div");
  meta.className = "message-meta";
  const name = document.createElement("span");
  name.className = "message-author";
  name.textContent = author;
  const time = document.createElement("time");
  const now = new Date(timestamp);
  time.className = "message-time";
  time.dateTime = now.toISOString();
  time.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  meta.append(name, time);

  const body = document.createElement("div");
  body.className = "message-body";
  if (author === "JAFAI" && content) renderAssistantBody(body, content);
  else body.textContent = content;
  message.append(meta, body);
  addMessageActions(message, body, data);
  messages.append(message);
  return body;
}

async function readChatStream(response, onText) {
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
    throw new Error("Chat returned an invalid stream. Please try again.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  let receivedText = "";

  function processEvent(event) {
    const data = event.split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""))
      .join("\n");
    if (!data) return; // Ignore keep-alive comments and metadata.
    if (data.trim() === "[DONE]") { finished = true; return; }
    let chunk;
    try { chunk = JSON.parse(data); }
    catch { throw new Error("Chat returned an invalid stream. Please try again."); }
    if (chunk.error) throw new Error("The AI service interrupted the response. Please try again.");
    const text = chunk.choices?.[0]?.delta?.content;
    if (typeof text === "string" && text) {
      receivedText += text;
      onText(text);
    }
  }

  function drainEvents() {
    let boundary;
    while (!finished && (boundary = /\r?\n\r?\n/.exec(buffer))) {
      const event = buffer.slice(0, boundary.index);
      buffer = buffer.slice(boundary.index + boundary[0].length);
      processEvent(event);
    }
  }

  try {
    while (!finished) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      drainEvents();
      if (done) {
        if (!finished && buffer.trim()) processEvent(buffer);
        break;
      }
    }
    if (!finished) throw new Error("The response was interrupted. Please try again.");
    if (!receivedText.trim()) throw new Error("The AI service returned an empty response. Please try again.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function sendMessage(text, image, editedMessage = null) {
  if (!text || text.length > 10000 || isReadingImage || isReadingDocument || isSending) return;
  if (editedMessage) {
    if (!latestUser(editedMessage)) return;
    stopResponse();
    const session = sessions.find((item) => item.id === activeSessionId);
    session.messages.splice(session.messages.indexOf(editedMessage));
    if (!session.messages.length) session.title = Array.from(text).slice(0, 30).join("");
    renderConversation();
  }
  editTarget = null;

  isSending = true;
  let session = sessions.find((item) => item.id === activeSessionId);
  if (!session) {
    session = {
      id: crypto.randomUUID(), title: Array.from(text).slice(0, 30).join(""),
      timestamp: new Date().toISOString(), messages: [],
    };
    sessions.unshift(session);
    activeSessionId = session.id;
  }
  session.timestamp = new Date().toISOString();
  const userMessage = { role: "user", content: text, timestamp: new Date().toISOString(), status: "complete" };
  if (image) userMessage.image = image;
  if (pendingDocument) userMessage.document = { name: pendingDocument.name, kind: pendingDocument.kind };
  const assistantMessage = { role: "assistant", content: "", timestamp: new Date().toISOString(), status: "streaming" };
  session.messages.push(userMessage, assistantMessage);
  const request = { controller: new AbortController(), reply: assistantMessage };
  currentRequest = request;
  document.querySelector("#empty-state")?.remove();
  const userBody = appendMessage("You", text, userMessage.timestamp, userMessage);
  exchangeStart = messages.lastElementChild;
  if (image) appendImage(userBody, image);
  if (userMessage.document) appendDocument(userBody, userMessage.document);
  clearImage(); input.value = "";
  updateComposer();
  const replyBody = appendMessage("JAFAI", "", assistantMessage.timestamp, assistantMessage);
  const responseTarget = exchangeStart;
  const pattern = parsePatternProtocol(text);
  const printMode = pattern ? "pattern" : isPdfRequest(text) ? "pdf" : "";
  if (pattern) {
    replyBody.textContent = `Executing Pattern Protocol. Analyzing the last ${pattern.count} messages...`;
  }
  replyBody.setAttribute("aria-busy", "true");
  if (mobileLayout.matches) {
    input.blur();
    document.activeElement?.blur();
    setTimeout(() => {
      if (activeSessionId !== session.id || exchangeStart !== responseTarget) return;
      updateMobileViewport();
      revealExchangeStart("instant");
    }, 150);
  } else {
    input.focus({ preventScroll: true });
  }
  // Measure the cleared composer now rather than waiting for ResizeObserver.
  document.documentElement.style.setProperty("--dock-height", `${dock.offsetHeight}px`);
  updateMobileViewport();
  revealExchangeStart();
  saveSessions();
  renderHistory();
  let hasReply = false;

  try {
    const payload = JSON.stringify({
      message: text,
      ...(image ? { image } : {}),
      ...(pendingDocument ? { document: { name: pendingDocument.name, kind: pendingDocument.kind, text: pendingDocument.text } } : {}),
      history: session.messages.slice(0, -2)
        .filter((message) => message.status === "complete" && message.content.trim())
        .map((message) => ({ role: message.role, content: message.content, ...(message.image ? { image: message.image } : {}) })),
    });
    if (new Blob([payload]).size > 4000000) throw new Error("This conversation's images exceed the upload limit. Start a new chat to continue.");
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      signal: AbortSignal.any([request.controller.signal, AbortSignal.timeout(35000)]),
    });
    if (currentRequest !== request) {
      await response.body?.cancel().catch(() => {});
      return;
    }
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.error || "Chat is unavailable. Please try again.");
    }
    await readChatStream(response, (text) => {
      if (currentRequest !== request) return;
      if (!hasReply) { replyBody.textContent = ""; hasReply = true; }
      const span = document.createElement("span");
      span.className = "fade-in-word";
      span.textContent = text;
      replyBody.append(span);
      assistantMessage.content += text;
      updateMessageCopyState();
      scheduleSave();
    });
    if (currentRequest === request) {
      assistantMessage.status = "complete";
      renderAssistantBody(replyBody, assistantMessage.content);
      if (printMode && assistantMessage.content.trim()) {
        printDocument(
          assistantMessage.content,
          pattern ? "Pattern Verdict" : pdfTitleFor(text, assistantMessage.content),
        );
      }
    }
  } catch (error) {
    if (currentRequest !== request) return;
    const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
    const errorText = timedOut
      ? "The request timed out. Please try again."
      : `Could not send: ${error.message || "Check your connection and try again."}`;
    if (hasReply) {
      const notice = document.createElement("span");
      notice.className = "stream-error";
      notice.textContent = `\n\n${errorText}`;
      replyBody.append(notice);
    } else {
      replyBody.textContent = errorText;
    }
    replyBody.classList.add("message-body--error");
    replyBody.setAttribute("role", "alert");
    assistantMessage.content = replyBody.textContent;
    assistantMessage.status = "error";
    // Preserve the failed message for retry without replacing a new draft.
    if (!input.value) input.value = text;
    if (image && !pendingImage) {
      pendingImage = image;
      imagePreview.src = image;
      imageName.textContent = "Image ready to retry";
      imageAttachment.hidden = false;
    }
  } finally {
    if (currentRequest === request) {
      replyBody.setAttribute("aria-busy", "false");
      currentRequest = null;
      isSending = false;
      saveSessions();
      updateComposer();
    }
  }
}

function updateMessageCopyState() {
  for (const entry of actionEntries) entry.copy.disabled = !entry.data.content.trim();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const image = pendingImage;
  const text = input.value.trim() || (image ? "Analyze this image structurally." : pendingDocument ? `Read ${pendingDocument.name} and summarize it.` : "");
  return sendMessage(text, image, editTarget);
});

input.addEventListener("input", updateComposer);
input.addEventListener("focus", () => {
  if (!mobileLayout.matches) return;
  updateMobileViewport();
  requestAnimationFrame(revealLatestMessage);
});
window.visualViewport?.addEventListener("resize", handleMobileViewportChange);
window.visualViewport?.addEventListener("scroll", handleMobileViewportChange);
window.addEventListener("resize", handleMobileViewportChange);
input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
});

// Track composer growth without changing the user's reading position.
new ResizeObserver(() => {
  document.documentElement.style.setProperty("--dock-height", `${dock.offsetHeight}px`);
}).observe(dock);

sidebarToggle.addEventListener("click", () => setSidebar(true));
exportButton.addEventListener("click", exportActiveChat);
importButton.addEventListener("click", () => { importFile.value = ""; importFile.click(); });
importFile.addEventListener("change", importChat);
document.querySelector("#sidebar-close").addEventListener("click", () => setSidebar(false));
sidebarBackdrop.addEventListener("click", () => setSidebar(false));
document.querySelector("#new-chat").addEventListener("click", () => selectSession(null));
document.addEventListener("keydown", (event) => {
  if (settingsDialog.open || messageMenu.open) return; // Dialogs and editors handle Escape first.
  if (event.key === "Escape" && sidebarOpen) setSidebar(false);
});
mobileLayout.addEventListener("change", () => {
  setSidebar(!mobileLayout.matches);
  updateMobileViewport();
});
window.addEventListener("pagehide", saveSessions);
loadSessions();
renderHistory();
renderConversation();
setSidebar(!mobileLayout.matches);
updateComposer();
updateMobileViewport();
