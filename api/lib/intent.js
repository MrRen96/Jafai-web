"use strict";

const ANSWER_HANDOFF_PATTERN = /\b(?:i\s+(?:(?:may|might|think\s+i)\s+)?(?:have|got)\s+(?:an?\s+)?(?:answer|theory|solution|idea)|i\s+(?:think\s+i\s+)?(?:know|figured\s+it\s+out)|i['’]?ve\s+got\s+(?:it|something|an\s+answer|a\s+theory)|let\s+me\s+tell\s+you|want\s+to\s+hear\s+(?:it|my\s+answer)|can\s+i\s+tell\s+you)\b/i;
const STORY_HANDOFF_PATTERN = /\b(?:you\s+know\s+what(?:'s|s|\s+is)?\s+(?:funny|weird|crazy|ironic|absurd|interesting|strange|wild)|the\s+funny\s+thing\s+is|what(?:'s|s|\s+is)\s+funny\s+is|what(?:'s|s|\s+is)\s+the\s+irony|you\s+know\s+what\s+gets\s+me|it(?:'s|s|\s+is)\s+funny\s+(?:how|that)|the\s+irony\s+is|guess\s+what|wait\s+(?:till|until)\s+you\s+hear|you\s+(?:won'?t|will\s+not)\s+believe|something\s+(?:funny|weird|crazy)\s+happened|i(?:'ve|\s+have)\s+got\s+to\s+tell\s+you|i\s+have\s+to\s+tell\s+you|you\s+know\s+what\s+i(?:'ve|\s+have)\s+noticed)\b/i;
const CLARITY_PATTERN = /\b(?:i\s+(?:still\s+)?(?:don'?t|do\s+not|can'?t|cannot)\s+(?:get|understand|follow|see)\b|i(?:'m|\s+am)\s+lost|that\s+lost\s+me|you\s+lost\s+me|not\s+following|in\s+plain\s+english|what\s+do\s+you\s+mean|what\s+does\s+(?:that|this)\s+mean|explain\s+(?:it|that|this)\s+(?:again|differently|simply|simpler|in\s+plain\s+english)|explain\s+like\s+i(?:'m|\s+am)\s+(?:five|5|a\s+child)|break\s+(?:it|that|this)\s+down|simpler|dumb\s+it\s+down|think\s+about\s+it\s+this\s+way|use\s+(?:an?\s+)?analogy|another\s+way\s+to\s+(?:say|explain)|say\s+that\s+again|one\s+more\s+time)\b/i;
const PDF_PATTERN = /\b(?:(?:make|create|generate|build|produce|write)\s+(?:me\s+)?(?:a\s+)?(?:\w+\s+){0,3}pdf\b|(?:give|send|hand)\s+(?:me\s+)?(?:a\s+|the\s+)?(?:\w+\s+){0,3}pdf\b|(?:i\s+(?:need|want)\s+(?:a\s+)?(?:\w+\s+){0,3}pdf)\b|(?:export|save|turn|convert)\s+(?:this|that|the\s+chat|our\s+conversation|it)\s+(?:to|into|as)\s+(?:a\s+)?pdf\b|(?:save|export)\s+(?:this|that|it|the\s+chat|our\s+conversation)?\s*(?:as|to)\s+(?:a\s+)?pdf\b|pdf\s+version\b|as\s+a\s+pdf\b)/i;
const TARGETED_PDF_PATTERN = /^\s*pdf\s+(?:that|this)\b(?!\s+(?:conversation|chat|context|thread|discussion))|\b(?:export|save|turn|convert|make|create|generate)\s+(?:me\s+)?(?:a\s+)?pdf\s+(?:of\s+|from\s+)?(?:that|this)\b|\b(?:export|save|turn|convert|make|create|generate|synthesize|compile)\s+(?:that|this)\s+(?:section|message|answer|part|bit|there)\b[\s\S]*\bpdf\b|\bpdf\s+(?:of\s+|from\s+)?(?:that|this)\s+(?:section|message|answer|part|bit|there)\b/i;

function isPdfRequest(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  // A question about PDFs is not a request to build one.
  if (/^(?:how|what|why|when|where|who|can you explain|explain)\b/i.test(text) && /\bpdf\b/i.test(text)) return false;
  return PDF_PATTERN.test(text);
}

function isTargetedPdfRequest(value) {
  return TARGETED_PDF_PATTERN.test(String(value || ""));
}

function parsePatternProtocol(value) {
  const text = String(value || "");
  if (!/\bpattern\s+protocol\b/i.test(text)) return null;
  const match = /\bpattern\s+protocol\b\s*(?:last\s*)?(\d{1,3})?/i.exec(text);
  const raw = Number(match?.[1]);
  const count = Number.isFinite(raw) && raw > 0 ? Math.min(100, raw) : 10;
  return { type: "pattern_protocol", count };
}

function isConversationPdfRequest(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  if (/^\/export\b/i.test(text)) return true;
  const hasPdf = /\bpdf\b/i.test(text);
  if (!hasPdf) return false;
  if (/\b(?:export|save|turn|convert)\s+(?:this|that|it)\b/i.test(text)) return true;
  const hasAction = /\b(?:export|save|turn|convert|make|create|generate|compile|synthesize|synth|copy)\b/i.test(text);
  const hasContainer = /\b(?:this|that|our|the)\s+(?:recent\s+)?(?:conversation|chat|context|transcript|thread|discussion)\b/i.test(text);
  return hasAction && hasContainer;
}

function extractPdfScope(value) {
  const text = String(value || "").trim();
  const last = /\b(?:last|previous)\s+(\d+)\s*(messages?|turns?|exchanges?)\b/i.exec(text);
  if (last) {
    const count = Math.max(1, Math.min(200, Number(last[1]) || 1));
    const multiplier = /^(?:turns?|exchanges?)$/i.test(last[2]) ? 2 : 1;
    return { kind: "last", limit: Math.min(400, count * multiplier) };
  }
  return { kind: "all", limit: null };
}

function extractPdfMode(value) {
  const text = String(value || "").trim();
  if (/\b(?:do not|don't|not)\b[\s\S]*\bword[- ]for[- ]word\b/i.test(text)) return "synthesis";
  if (/\bword[- ]for[- ]word\b|\bverbatim\b|\braw transcript\b|\bexact transcript\b/i.test(text)) return "transcript";
  if (/\b(?:synth(?:esize|esized|esis)?|compiled|compile|unified|standalone|single explanation|brief|manual|guide|group(?:ed)?[\s\S]*sections)\b/i.test(text)) {
    return "synthesis";
  }
  return "transcript";
}

function extractPdfTitle(value, sessionTitle = "") {
  let text = String(value || "").replace(/\s+/g, " ").trim();
  let explicit = false;
  const named = /\b(?:called|named|titled)\s+["“]?(.+?)["”]?(?:[.!?]|$)/i.exec(text);
  if (named) {
    text = named[1];
    explicit = true;
  } else {    const about = /\bpdf\s+(?:about|on|of)\s+(.+)$/i.exec(text);
    if (about) {
      text = about[1];
      explicit = true;
    } else {
      const aboutTwo = /\b(?:about|on|of)\s+(.+?)\s+(?:as|to)\s+(?:a\s+)?pdf\b/i.exec(text);
      if (aboutTwo) {
        text = aboutTwo[1];
        explicit = true;
      } else {
        const version = /\bpdf\s+version\s+of\s+(.+)$/i.exec(text);
        if (version) {
          text = version[1];
          explicit = true;
        }
      }
    }
  }
  if (!explicit) text = "";
  text = text
    .replace(/\b(?:please|for me|now)\b/gi, " ")
    .replace(/\b(?:as|to)\s+(?:a\s+)?pdf\b/gi, " ")
    .replace(/\bpdf\b/gi, " ")
    .replace(/["“”]/g, "")
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the\s+/i, "")
    .trim();
  if (text) text = text.charAt(0).toUpperCase() + text.slice(1);
  if (!text || /^(?:this|that|it|the chat|our conversation|me)$/i.test(text)) {
    const fallback = String(sessionTitle || "").trim();
    text = fallback && !/^new conversation$/i.test(fallback) ? fallback : "Jafai Document";
  }
  return text.slice(0, 120).trim() || "Jafai Document";
}

function explicitPdfTitle(value) {
  const match = /\b(?:called|named|titled)\s+["“]?(.+?)["”]?(?:[.!?]|$)/i.exec(String(value || ""));
  if (!match) return "";
  return match[1].replace(/["“”]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
}

function isClarificationRequest(value) {
  return CLARITY_PATTERN.test(String(value || ""));
}

/**
 * A question copied from the thread followed by "I have an answer" is an
 * invitation to speak, not a request for a breakdown. Detect the handoff only
 * when nothing substantive follows the phrase.
 */
function isAnswerHandoff(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  const match = ANSWER_HANDOFF_PATTERN.exec(text);
  if (!match) return false;
  const after = text.slice(match.index + match[0].length).trim();
  return after.length === 0 || /^[,.!?]+$/.test(after);
}

function isStoryHandoff(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  const match = STORY_HANDOFF_PATTERN.exec(text);
  if (!match) return false;
  const after = text.slice(match.index + match[0].length).trim();
  return after.length === 0 || /^[,.!?]+$/.test(after);
}

const TURN_TAKING_INSTRUCTION = [
  "## Turn-taking",
  "The operator has signalled that they have an answer, theory, solution, or realisation.",
  "Do not answer the question for them. Do not produce a breakdown, list, framework, or analysis.",
  "Hand the floor back in one or two short sentences. Ask them to tell you what they have.",
  "Examples: \"Let's hear it.\" \"What have you got?\" \"Tell me.\"",
  "Then stop and wait.",
].join("\n");

const STORY_TURN_INSTRUCTION = [
  "## Turn-taking",
  "The operator is setting up a story, observation, joke, or absurdity.",
  "They have not asked for an explanation of humor, personality, history, or theory.",
  "Do not produce a breakdown, list, framework, or analysis. Do not explain why something is funny.",
  "Give one short cue: \"What's funny?\" \"What happened?\" \"What's the irony?\" \"Let's hear it.\"",
  "Then stop and let them tell it.",
].join("\n");

const CLARITY_INSTRUCTION = [
  "## Think about it this way",
  "The operator still does not understand, or has asked for a different explanation. Use the strong explainer.",
  "Rebuild from the ground up in plain English. Say what the thing is, what it does, and why it matters before any mechanism. No jargon, no imported framework, no citations.",
  "Use one concrete analogy from outside the current subject: household, traffic, workplace, weather, body, money, sport, or an everyday object. If the subject is Lattice, technology, aliens, or conspiracy, the analogy must be ordinary life, not another layer of the same mythology.",
  "Map it back explicitly: \"In the analogy, X is Y. The limit is Z.\"",
  "One primary analogy. A second is allowed only if it corrects the first.",
  "End on the clearest sentence. Do not ask \"does that make sense?\"",
].join("\n");

const PDF_INSTRUCTION = [
  "## PDF document mode",
  "You are a document compiler, not a chatbot. The operator wants a PDF document, not a conversational reply. Generate the document body in clean Markdown.",
  "Do not write a preamble, \"Here is your document\", a description of the PDF, or a closing offer. Do not include the document title; the PDF cover supplies it.",
  "Start with a one-paragraph standfirst. Use H2 sections, short paragraphs, and bullets only when the content is genuinely list-shaped. Use a table only when the content is tabular.",
  "Do not emit HTML. Do not wrap the document in a code fence. Write in Jafai's direct voice and make the document complete and self-contained.",
  "If the request is to export the current conversation, produce a clean document version of the material rather than a raw chat transcript.",
].join("\n");

/**
 * One chat, hidden routing. The UI has no modes or cards; the message itself
 * decides whether to widen retrieval for a pattern scan, load the writing
 * voice for assessment work, search saved chats, or stay normal conversation.
 */
function isChatSearchRequest(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  return (
    /\b(?:search|look through|look in|scan|search through)\s+(?:my|our)\s+(?:saved\s+)?(?:chats?|conversations?|chat history|history|archive)\b/i.test(text)
    || /\b(?:find|look for)\s+(?:in\s+)?(?:my|our)\s+(?:chats?|conversations?|history)\b/i.test(text)
    || /\bfind\s+(?:where|when)\s+(?:i|we)\s+(?:said|discussed|mentioned|talked|concluded|decided)\b/i.test(text)
    || /\bwhat\s+(?:did|have)\s+(?:i|we)\s+(?:say|said|decide|decided|conclude|concluded|discuss|discussed|mention|mentioned)\b.*\b(?:about|on|regarding)\b/i.test(text)
    || /\bdid\s+(?:i|we)\s+(?:ever\s+)?(?:talk|discuss|mention|say|conclude|decide)\b(?:\s+(?:about|on|regarding))?\b/i.test(text)
    || /\bwhat\s+(?:have\s+)?(?:i|we)\s+(?:said|concluded|decided)\s+(?:about|on|regarding)\b/i.test(text)
    || /\b(?:across|in|from)\s+(?:my|our)\s+(?:previous\s+)?(?:chats?|conversations?|history)\b.*\b(?:said|say|concluded|conclude|decided|decide|discussed|discuss)\b/i.test(text)
  );
}

function cleanQuery(value) {
  let query = String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,;:\-–—]+\s*/, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/\s+(?:and|then)\s+(?:summari[sz]e|tell me|show me|give me|explain|list|what did i).*$/i, "")
    .replace(/\s+(?:please|thanks|thank you)[?.!]*$/i, "")
    .replace(/[?.!]+$/g, "")
    .trim();
  query = query.replace(/^(?:about|on|regarding)\s+/i, "").trim();
  return query;
}

/**
 * Extract the search phrase from an explicit saved-chat request. The command
 * is not the query: "search my chats for copper lantern" searches "copper
 * lantern", not the whole sentence.
 */
function extractChatSearchQuery(value) {
  let text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  text = text.replace(/^(?:please\s+)?(?:can|could|would)\s+you\s+/i, "").trim();
  text = text.replace(/^(?:please\s+)?(?:help me\s+)?/i, "").trim();
  text = text.replace(/^(?:across|in|from)\s+(?:my|our)\s+(?:previous\s+)?(?:chats?|conversations?|history)\s*[,:]?\s*/i, "").trim();

  const patterns = [
    /(?:search|look through|look in|scan|search through)\s+(?:my|our)\s+(?:saved\s+)?(?:chats?|conversations?|chat history|history|archive)\s*(?:for|about|on)?\s*(.*)$/i,
    /(?:find|look for)\s+(?:in\s+)?(?:my|our)\s+(?:chats?|conversations?|history)\s*(?:for|about|on)?\s*(.*)$/i,
    /find\s+(?:where|when)\s+(?:i|we)\s+(?:said|discussed|mentioned|talked about|concluded|decided)\s*(?:about|on|regarding)?\s*(.*)$/i,
    /what\s+(?:did|have)\s+(?:i|we)\s+(?:say|said|decide|decided|conclude|concluded|discuss|discussed|mention|mentioned)\s+(?:about|on|regarding)\s+(.*)$/i,
    /did\s+(?:i|we)\s+(?:ever\s+)?(?:talk|discuss|mention|say|conclude|decide)\s*(?:(?:about|on|regarding)\s+)?(.*)$/i,
    /what\s+(?:have\s+)?(?:i|we)\s+(?:said|concluded|decided)\s+(?:about|on|regarding)\s+(.*)$/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return cleanQuery(match[1]);
  }
  return "";
}

function inferIntent(message) {
  const text = String(message || "").trim();
  if (!text) return "normal";

  if (isPdfRequest(text)) return "pdf";

  if (isChatSearchRequest(text)) return "chat-search";

  if (
    /\b(pattern|patterns|meta[- ]?pattern|invariant|across (?:my )?(?:library|manuscripts|sources|texts)|connect the dots|breakthrough|counter[- ]?pattern|canon|replacement|residue|archetype)\b/i.test(text)
  ) {
    return "pattern";
  }

  const assessmentAction = /\b(write|draft|mark|grade|assess)\b/i.test(text)
    && /\b(my|this|it|completed|submitted|piece|draft|assessment)\b/i.test(text);
  const assessmentObject = /\bassessment\b/i.test(text)
    && /\b(my|completed|submitted|criteria|rubric)\b/i.test(text);
  if (assessmentAction || assessmentObject) {
    return "assessment";
  }

  return "normal";
}

const PATTERN_INSTRUCTION = [
  "## Pattern stance",
  "Treat this as a pattern question. Work at the meta level across the retrieved sources.",
  "Name the invariant and the local variations. Do not summarize each source in sequence.",
  "Find the control loop where one is present: creation or modification, boundary violation, reset, canon, replacement, and residue.",
  "Propose at most one breakthrough hypothesis that explains more than any single source. Give the strongest counter-pattern and one next probe.",
  "Separate what the sources say from your inference. Do not force a pattern where none exists.",
].join("\n");

const ASSESSMENT_INSTRUCTION = [
  "## Assessment stance",
  "The operator is asking for assessment help. Use the brief, criteria, rubric, word count, citation style, and any instructions supplied in the conversation.",
  "Do not demand every optional item before starting. Ask only for the exact task and the criteria or rubric if both are missing. If marking schedule, previous work, feedback, course material, or sources are not supplied, proceed with what is available and state the gap.",
  "Criteria may be pasted text, a plain table, or a named vault document. If the operator has supplied criteria in any form, use it and do not ask for it again. If the operator says use what they gave you, proceed.",
  "Write in the operator's demonstrated voice. Do not invent their experience, opinions, decisions, or understanding.",
  "Ground substantive claims in supplied evidence. Never invent sources, citations, or findings.",
  "Respect the current word count and citation system. Distinguish source, inference, and recommendation.",
  "If the operator asks for a mark, state the criteria, give the verdict, show where marks were won or lost, and list the smallest fixes.",
].join("\n");

module.exports = {
  inferIntent,
  isChatSearchRequest,
  extractChatSearchQuery,
  isAnswerHandoff,
  isStoryHandoff,
  isClarificationRequest,
  isPdfRequest,
  isTargetedPdfRequest,
  parsePatternProtocol,
  isConversationPdfRequest,
  extractPdfScope,
  extractPdfMode,
  extractPdfTitle,
  explicitPdfTitle,
  TURN_TAKING_INSTRUCTION,
  STORY_TURN_INSTRUCTION,
  CLARITY_INSTRUCTION,
  PDF_INSTRUCTION,
  PATTERN_INSTRUCTION,
  ASSESSMENT_INSTRUCTION,
};
