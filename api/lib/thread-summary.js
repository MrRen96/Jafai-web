"use strict";

const MAX_SUMMARY_CHARS = 1800;
const MAX_ITEMS = 6;
const DECISION_PATTERN = /\b(decided|agreed|we will|i will|the plan is|conclusion|concluded|next step|settled|resolved|fixed|judgement)\b/i;
const WORKING_PATTERN = /\b(hypothesis|working model|the missing piece|the mechanism is|if .+ then|what this means|the pattern is)\b/i;

function clean(value) {
  return String(value ?? "").replace(/\u0000/g, " ").replace(/\s+/g, " ").trim();
}

function sentences(value) {
  return clean(value).match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [];
}

function addUnique(list, value, max = MAX_ITEMS) {
  const text = clean(value).slice(0, 240);
  if (!text) return;
  const key = text.toLowerCase().replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
  if (!key || list.some((item) => item.key === key)) return;
  list.push({ key, text });
  if (list.length > max) list.shift();
}

/**
 * Deterministic rolling summary. It keeps the thread's questions, decisions,
 * and open questions without another model call. This is intentionally not a
 * prose summary: it is a compact continuity scaffold.
 */
function buildThreadSummary(messages) {
  const questions = [];
  const decisions = [];
  const open = [];
  const working = [];
  for (const message of Array.isArray(messages) ? messages : []) {
    if (!message || !["user", "assistant"].includes(message.role)) continue;
    const parts = sentences(message.content);
    for (const part of parts) {
      if (message.role === "assistant" && DECISION_PATTERN.test(part)) addUnique(decisions, part);
      if (message.role === "assistant" && WORKING_PATTERN.test(part)) addUnique(working, part, 3);
    }
    if (message.role === "user") {
      const question = parts.find((part) => part.includes("?")) || parts[0];
      addUnique(questions, question);
      if (String(message.content).includes("?")) addUnique(open, question);
    }
  }
  const lines = ["Earlier thread summary:"];
  if (questions.length) lines.push(`Topics: ${questions.map((item) => item.text).join(" | ")}`);
  if (working.length) lines.push(`Working hypothesis: ${working.map((item) => item.text).join(" | ")}`);
  if (decisions.length) lines.push(`Decisions: ${decisions.map((item) => item.text).join(" | ")}`);
  if (open.length) lines.push(`Open questions: ${open.map((item) => item.text).join(" | ")}`);
  if (lines.length === 1) return "";
  let summary = lines.join("\n");
  if (summary.length > MAX_SUMMARY_CHARS) summary = `${summary.slice(0, MAX_SUMMARY_CHARS - 1).trimEnd()}...`;
  return summary;
}

module.exports = { buildThreadSummary, MAX_SUMMARY_CHARS };

