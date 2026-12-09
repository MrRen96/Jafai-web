"use strict";

function questionCadenceFor(history) {
  const assistants = (Array.isArray(history) ? history : [])
    .filter((message) => message?.role === "assistant" && typeof message.content === "string")
    .slice(-2);
  const endsWithQuestion = (message) => /\?\s*$/.test(message.content.trim());
  if (assistants.length && endsWithQuestion(assistants[assistants.length - 1])) return "rest";
  if (assistants.length === 2 && assistants.every(endsWithQuestion)) return "rest";
  return "open";
}

function chooseRegister(message, history = [], knowledge = "") {
  const text = String(message || "").replace(/\s+/g, " ").trim();
  const words = (text.match(/[A-Za-z0-9']+/g) || []).length;
  const casual = /^(?:hi|hey|hello|yo|sup|what'?s up|how'?s it going|good morning|good evening|thanks|thank you|ok|okay|yeah|yep|nah|lol|nice|cool)\b/i.test(text);
  if (casual && words <= 7) return "casual";
  if (/\b(?:manuscript|chapter|document|source|quote|evidence|thesis|analysis|framework|mechanism|pattern|library|archive|pdf|docx)\b/i.test(text)) return "precise";
  if (/###\s+/.test(String(knowledge || ""))) return "precise";
  return "default";
}

module.exports = { questionCadenceFor, chooseRegister };
