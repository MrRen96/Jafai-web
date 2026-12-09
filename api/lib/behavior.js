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

function requestedExampleCount(message) {
  const text = String(message || "").replace(/\s+/g, " ").trim();
  if (!/\bexamples?\b/i.test(text)) return 0;
  if (/\bfor example\b/i.test(text) && !/\b(?:give|show|list|provide|need|want|give me|explain with)\b/i.test(text)) return 0;
  const numbered = /\b(\d{1,2})\s+(?:examples?|ways?|cases?|instances?)\b/i.exec(text);
  if (numbered) return Math.max(1, Math.min(10, Number(numbered[1]) || 1));
  if (/\b(?:an?|one)\s+example\b/i.test(text)) return 1;
  if (/\bexamples\b/i.test(text)) return 10;
  return 0;
}

function isProvenanceQuestion(message) {
  return /\b(?:where\s+(?:did|does|do)\s+(?:this|that|it|you)\s+(?:come|get)|where\s+(?:the\s+)?(?:information|info|data|this|that|it)\s+(?:came|comes|is)\s+from|where\s+(?:is|was)\s+(?:this|that|it)\s+from|what(?:'s|\s+is)\s+your\s+source|source\s+of\s+(?:this|that|the information)|how\s+do\s+you\s+know\s+(?:this|that)|what\s+are\s+you\s+basing\s+(?:this|that)\s+on)\b/i.test(String(message || ""));
}

module.exports = { questionCadenceFor, chooseRegister, requestedExampleCount, isProvenanceQuestion };
