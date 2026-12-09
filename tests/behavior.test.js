"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { buildPublicSystemPrompt } = require("../api/lib/public-persona");
const { questionCadenceFor, chooseRegister, requestedExampleCount, isProvenanceQuestion } = require("../api/lib/behavior");
const { buildThreadSummary } = require("../api/lib/thread-summary");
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

test("cadence, register, and thread summary preserve the Desktop rhythm", () => {
  assert.equal(questionCadenceFor([{ role: "assistant", content: "Where does that leave us?" }]), "rest");
  assert.equal(questionCadenceFor([{ role: "assistant", content: "That is the shape of it." }]), "open");
  assert.equal(chooseRegister("Hello", [], ""), "casual");
  assert.equal(chooseRegister("What does the manuscript say about the pattern?", [], ""), "precise");
  assert.equal(requestedExampleCount("Give me 10 examples in plain English"), 10);
  assert.equal(requestedExampleCount("Give me an example"), 1);
  assert.equal(isProvenanceQuestion("Tell me where the information came from without telling me where it came from"), true);
  assert.equal(isProvenanceQuestion("Where did you get that?"), true);
  assert.equal(isProvenanceQuestion("Tell me about the manuscript"), false);
  const summary = buildThreadSummary([
    { role: "user", content: "We need a plan?" },
    { role: "assistant", content: "We agreed to keep the local model." },
  ]);
  assert.match(summary, /Earlier thread summary/);
  assert.match(summary, /Decisions:/);
});

test("public prompt keeps the deeper Desktop reasoning sections", () => {
  const prompt = buildPublicSystemPrompt({ exampleCount: 10, provenance: true });
  assert.match(prompt, /## Public readability contract/);
  assert.match(prompt, /2-4 short paragraphs/);
  assert.match(prompt, /## Requested examples/);
  assert.match(prompt, /exactly 10 numbered examples/);
  assert.match(prompt, /## Provenance questions/);
  assert.match(prompt, /Do not expose a file name/);
  assert.match(prompt, /## The Workshop/);
  assert.match(prompt, /## Breakthrough partner/);
  assert.match(prompt, /## Cross-referencing/);
  assert.match(prompt, /## Human reasoning/);
});
