"use strict";

const MAX_TRANSCRIPT_CHARS = 20_000;

function shortError(error, limit = 320) {
  const text = String(error || "").replace(/\s+/g, " ").trim();
  return text.slice(0, limit) + (text.length > limit ? "..." : "");
}

function formatPatternTranscript(messages, count = 10) {
  const selected = (Array.isArray(messages) ? messages : [])
    .filter((message) => message && ["user", "assistant"].includes(message.role) && String(message.content || "").trim())
    .slice(-Math.max(1, Math.min(100, Number(count) || 10)));
  const lines = selected.map((message) => {
    const role = message.role === "user" ? "USER" : "JAFAI";
    return `${role}: ${String(message.content || "").trim()}`;
  });
  let text = lines.join("\n\n");
  let truncated = false;
  if (text.length > MAX_TRANSCRIPT_CHARS) {
    truncated = true;
    const prefix = `[Earlier transcript truncated at ${MAX_TRANSCRIPT_CHARS.toLocaleString("en-NZ")} characters.]`;
    const available = Math.max(0, MAX_TRANSCRIPT_CHARS - prefix.length - 2);
    const tail = text.slice(-available);
    const boundary = tail.indexOf("\n\n");
    const tidy = boundary >= 0 ? tail.slice(boundary + 2) : tail;
    text = `${prefix}\n\n${tidy}`.slice(0, MAX_TRANSCRIPT_CHARS);
  }
  return { text, count: selected.length, truncated };
}

function buildPatternProtocolPrompt(count, transcript) {
  return [
    "You are operating under the Pattern Protocol.",
    `Below is a raw transcript of the last ${count} messages between the Operator and Jafai.`,
    "",
    "TRANSCRIPT:",
    transcript,
    "",
    "YOUR DIRECTIVE:",
    "1. Do NOT summarize chronologically. Do not say 'The user asked X, and the AI replied with Y.'",
    "2. Extract the core pattern, theme, or logic that connects these messages.",
    "3. Act as a Gap Filler. Fill in the missing logical links implied by the pattern.",
    "4. Provide the Final Verdict. A synthesized conclusion that reads as a single, authoritative explanation.",
    "5. End with a section titled exactly '## Pattern Reasoning'. In that section, provide a concise 2-3 paragraph logical breakdown of WHY this pattern exists: the underlying mechanisms, and the assumptions that were challenged or confirmed.",
    "",
    "Format the output in clean Markdown. Be direct. No conversational filler.",
  ].join("\n");
}

function isPatternProtocol(value) {
  return /\bpattern\s+protocol\b/i.test(String(value || ""));
}

function parsePatternProtocol(value) {
  const text = String(value || "");
  if (!isPatternProtocol(text)) return null;
  const match = /\bpattern\s+protocol\b\s*(?:last\s*)?(\d{1,3})?/i.exec(text);
  const raw = Number(match?.[1]);
  const count = Number.isFinite(raw) && raw > 0 ? Math.min(100, raw) : 10;
  return { type: "pattern_protocol", count };
}

module.exports = {
  formatPatternTranscript,
  buildPatternProtocolPrompt,
  isPatternProtocol,
  parsePatternProtocol,
  shortError,
  MAX_TRANSCRIPT_CHARS,
};
