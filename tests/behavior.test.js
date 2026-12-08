"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { buildPublicSystemPrompt } = require("../api/lib/public-persona");
const { parsePatternProtocol, formatPatternTranscript } = require("../api/lib/pattern");
const { isPdfRequest, isAnswerHandoff, isClarificationRequest } = require("../api/lib/intent");

test("public persona keeps the Desktop rules but removes private Desktop identity", () => {
  const prompt = buildPublicSystemPrompt({ knowledge: "Public knowledge." });
  assert.match(prompt, /Public Web Deployment/);
  assert.match(prompt, /## Safety/);
  assert.match(prompt, /## Voice and Tone/);
  assert.match(prompt, /## Final Check/);
  assert.match(prompt, /Public knowledge\./);
  assert.equal(prompt.includes("Rene"), false);
  assert.equal(prompt.includes("Qwen"), false);
  assert.equal(prompt.includes("Vulkan"), false);
});

test("Pattern Protocol parses a count and caps the transcript", () => {
  assert.deepEqual(parsePatternProtocol("Pattern Protocol 10"), { type: "pattern_protocol", count: 10 });
  assert.deepEqual(parsePatternProtocol("pattern protocol"), { type: "pattern_protocol", count: 10 });
  const transcript = formatPatternTranscript([
    { role: "user", content: "one" },
    { role: "assistant", content: "two" },
    { role: "user", content: "three" },
  ], 2);
  assert.equal(transcript.count, 2);
  assert.match(transcript.text, /JAFAI: two/);
  assert.equal(transcript.text.includes("USER: one"), false);
});

test("intent routing recognizes PDF, handoff, and clarification", () => {
  assert.equal(isPdfRequest("Make a PDF called Field Notes"), true);
  assert.equal(isPdfRequest("What is a PDF?"), false);
  assert.equal(isAnswerHandoff("I have an answer"), true);
  assert.equal(isClarificationRequest("I still don't get it"), true);
});
