"use strict";

/**
 * Minimal, safe markdown for the Jafai renderer.
 *
 * Security rule: the model text is HTML-escaped BEFORE any markdown
 * substitution. The only tags in the output are the ones this file writes, so
 * vault chunks or a model that echoes them cannot inject HTML or script.
 *
 * Supported: **bold**, __bold__, *italic*, _italic_, `code`, # to ######
 * headings as a small styled subheading, * / - / + bullets, numbered lists,
 * and paragraphs separated by blank lines.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.JafMarkdown = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function inline(escaped) {
    const codes = [];
    const images = [];
    let text = escaped.replace(/`([^`\n]+)`/g, (_, code) => {
      const token = `\u0001JAFCODE${codes.length}\u0001`;
      codes.push(`<code>${code}</code>`);
      return token;
    });

    // Pull images out before emphasis transforms so asterisks in a URL or alt
    // text cannot be turned into markup.
    text = text.replace(
      /!\[([^\]\n]*)\]\((https:\/\/[^\s)]+)\)/gi,
      (_, alt, src) => {
        const token = `\u0001JAFIMG${images.length}\u0001`;
        images.push(`<img class="md-image" src="${src}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`);
        return token;
      },
    );

    text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/(^|[^\w])__([^_\n]+)__(?!\w)/g, "$1<strong>$2</strong>");
    text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    text = text.replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");

    return text
      .replace(/\u0001JAFIMG(\d+)\u0001/g, (_, index) => images[Number(index)] || "")
      .replace(/\u0001JAFCODE(\d+)\u0001/g, (_, index) => codes[Number(index)] || "");
  }

  function blocks(escaped) {
    const lines = escaped.split("\n");
    const out = [];
    let paragraph = [];
    let list = null;

    function flushParagraph() {
      if (!paragraph.length) return;
      out.push(`<p>${inline(paragraph.join(" "))}</p>`);
      paragraph = [];
    }

    function flushList() {
      if (!list) return;
      const items = list.items.map((item) => {
        const text = typeof item === "string" ? item : item.text;
        let html = `<li>${inline(text)}`;
        if (item && Array.isArray(item.children) && item.children.length) {
          html += `<ul>${item.children.map((child) => `<li>${inline(child)}</li>`).join("")}</ul>`;
        }
        return `${html}</li>`;
      }).join("");
      out.push(`<${list.type}>${items}</${list.type}>`);
      list = null;
    }

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex].replace(/\s+$/, "");
      if (!line.trim()) {
        flushParagraph();
        if (list) {
          // A blank line between list items is common model formatting. Keep
          // one list so <ol> numbers sequentially instead of restarting at 1.
          let next = lineIndex + 1;
          while (next < lines.length && !lines[next].trim()) next += 1;
          const nextLine = next < lines.length ? lines[next].replace(/\s+$/, "") : "";
          const continues = list.type === "ul"
            ? /^\s{0,3}[*+-]\s+/.test(nextLine)
            : (/^\s{0,3}\d+[.)]\s+/.test(nextLine) || /^\s{0,3}[*+-]\s+/.test(nextLine));
          if (!continues) flushList();
        }
        continue;
      }

      const standaloneLabel = /^\s{0,3}\*\*([^*\n]+)\*\*\s*$/.exec(line);
      if (standaloneLabel) {
        flushParagraph();
        flushList();
        out.push(`<p class="md-label"><strong>${inline(standaloneLabel[1])}</strong></p>`);
        continue;
      }

      const heading = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (heading) {
        flushParagraph();
        flushList();
        out.push(`<h3 class="md-subheading">${inline(heading[2])}</h3>`);
        continue;
      }

      const fence = /^\s{0,3}(`{3,}|~{3,})\s*([A-Za-z0-9_+.-]*)\s*$/.exec(line);
      if (fence) {
        flushParagraph();
        flushList();
        const marker = fence[1][0];
        const language = fence[2] || "";
        const code = [];
        lineIndex += 1;
        while (lineIndex < lines.length) {
          const candidate = lines[lineIndex].replace(/\s+$/, "");
          const closing = new RegExp(`^\\s{0,3}${marker}{3,}\\s*$`).test(candidate);
          if (closing) break;
          code.push(candidate);
          lineIndex += 1;
        }
        const languageClass = language ? ` data-language="${language}"` : "";
        out.push(`<pre class="md-code-block"${languageClass}><code>${code.join("\n")}</code></pre>`);
        continue;
      }

      const bullet = /^\s{0,3}[*+-]\s+(.+)$/.exec(line);
      if (bullet) {
        flushParagraph();
        if (list?.type === "ol" && list.items.length) {
          const last = list.items[list.items.length - 1];
          if (!Array.isArray(last.children)) last.children = [];
          last.children.push(bullet[1]);
          continue;
        }
        if (!list || list.type !== "ul") {
          flushList();
          list = { type: "ul", items: [] };
        }
        list.items.push({ text: bullet[1], children: [] });
        continue;
      }

      const numbered = /^\s{0,3}\d+[.)]\s+(.+)$/.exec(line);
      if (numbered) {
        flushParagraph();
        if (!list || list.type !== "ol") {
          flushList();
          list = { type: "ol", items: [] };
        }
        list.items.push({ text: numbered[1], children: [] });
        continue;
      }

      flushList();
      paragraph.push(line.trim());
    }

    flushParagraph();
    flushList();
    return out.join("\n");
  }

  function renderMarkdown(value) {
    const raw = String(value ?? "").replace(/\r\n?/g, "\n");
    // Escape first. Every substitution below runs on this escaped string.
    return blocks(escapeHtml(raw));
  }

  return { escapeHtml, renderMarkdown };
});
