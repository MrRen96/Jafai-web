# JAFAI (Just Another Fucking AI)

**Created and Authored by The Observer.**

This project is open-source, but the structural frameworks, the 26 knowledge modules, and the Dark Arts manual are the original intellectual property of The Observer.

A vanilla HTML, CSS, and JavaScript chat frontend with a Vercel Serverless backend.

The chat and composer share a centered 900px reading column within the main
panel beside the sidebar. A compact header replaces the large centered logo; branding
lives in the sidebar and reappears at the top left when the sidebar is closed.
The viewport uses a flex column: the conversation scrolls in the remaining space
above the bottom composer, without fixed header-height calculations or composer
overlap. Mobile uses the full viewport with small edge gutters and an overlay
sidebar. The sidebar keeps square corners; message bubbles use 8px corners,
the composer 12px, and Send 4px. The surface uses the Astenics palette: deep navy backgrounds, gold accents, muted blue-grey labels, and off-white text. The brand wordmark is shifted to gold to match.

The root manifest and service worker enable PWA installation. The gear above
the sidebar's local-vault caption opens a compact Settings dialog. Its
`[ Install App ]` action is hidden until the browser fires `beforeinstallprompt`.
It opens that native prompt on click, hides after acceptance, and stays hidden
in standalone mode (including iOS `navigator.standalone`). Dismissed prompts
are single-use; the button waits for the browser to offer a new one. Browsers
without this event, including iOS Safari, use their own Add to Home Screen menu.

The service worker caches only the public shell (HTML, CSS, JS, logo, manifest,
and app icons). It tries the network first and uses cached assets when offline.
Chat API requests, knowledge files, and chat history are never intercepted or
cached by it. Offline users can browse their local history and import/export
chats; new AI responses require an internet connection. Old JAFAI shell caches
are removed on worker activation; localStorage is retained. Installation and
service worker support require HTTPS (or localhost during development).

Deploy this directory to Vercel using the Other framework preset, no build
command, and the project root as the output directory. Add `DEEPSEEK_API_KEY`
in the project's environment variables for the environments you use, then
deploy (or redeploy after changing the key). The key stays on the server.

For local development, use `npx vercel dev` with `DEEPSEEK_API_KEY` in
`.env.local` (see `.env.example`). Opening `index.html` directly or using a
static-only server will display the UI but cannot run `/api/chat`.

Type a message and press Enter or click the arrow to send. Shift+Enter adds a
new line. The frontend posts `{ "message": "...", "history": [...] }` to `/api/chat`, which
returns DeepSeek's raw server-sent events (SSE), or a JSON `error` before the
stream begins. The browser decodes content deltas incrementally into fading
text spans. Sending smoothly reveals the start of the new JAFAI reply; incoming
chunks and completion leave the reading position unchanged. Reduced-motion
preferences disable smooth scrolling and fading. Interrupted streams retain partial text with an inline error.
On mobile, keyboard resizes update the visible app height and viewport offset.
Input focus reveals the beginning of the latest reply, not its final line.
On mobile, Send blurs the input to dismiss the keyboard, then rechecks viewport
size and reveals the same reply's beginning after 150ms. Flex layout reserves the composer's actual
height below the scroll region, which keeps 24px of bottom padding. Desktop
Send retains its existing input focus.
The viewport meta tag requests `interactive-widget=resizes-content`; VisualViewport supplies
a fallback for overlay keyboards. These layout adjustments are limited to the
existing mobile breakpoint; desktop layout and focus behavior stay unchanged.
Sending is disabled during a
request; failures appear inline and restore the message for retry if there
is no newer draft.

Chat sessions are saved in this browser's `localStorage` under
`jafai.chatSessions.v1`. Each session contains an ID, the first 30 characters of
its first user message as its title, a last-message timestamp, and messages
with roles, content, timestamps, and delivery status. The last selected session
is remembered under `jafai.activeSession.v1`. New Chat creates a session only
when the first message is sent. The sidebar restores, selects, and deletes
saved sessions. Switching chats stops an in-flight response and keeps partial
text; deleting the active chat also stops it. Streaming text is saved at most
every 200ms and flushed when the response ends or the page is hidden.

The history vault is client-side only; no database, account, or history-sync
API is involved. Browser storage is specific to the site's origin and browser
profile; clearing site data removes it. Storage failures show an inline notice
and leave the current chat usable in memory. Malformed stored history is left
untouched. On send, the active conversation's prior completed messages and the
new user message are sent to the cloud endpoint for conversation context. Other
saved sessions are not included. Failed and interrupted assistant responses are
excluded from follow-up context.

The sidebar's bottom actions sit above the local-vault caption. `↑ Export`
exports the active saved conversation as a UTF-8 `.txt`
file with `USER:` and `JAFAI:` labels. The filename includes the session date
and a sanitized title. Where `navigator.canShare({ files })` confirms support,
the export opens the native share sheet with the text file. Otherwise it uses
the local Blob download. Share failures fall back to download, except that
cancelling the share sheet does nothing. Export does not call the backend.
Pending streamed text is saved before export. The share sheet requires HTTPS
(or localhost) and a user click; available save/share targets depend on the device.
The action is disabled for a blank New Chat.

`+ Import` uses the browser's native file picker (`.txt` / `text/plain`,
without camera capture) and FileReader to restore
`USER:` / `JAFAI:` message blocks into a new saved session. Multiline messages,
UTF-8, Windows line endings, and a UTF-8 BOM are supported. Import itself makes
no network request; imported content is sent as conversation context only when
the user sends a new message. The first message must be `USER:`. Labels must
start at the beginning of a line; label-like lines inside message text are
interpreted as new message boundaries by this plain-text format. Import accepts
files up to 1 MB and transcripts up to 1,000 messages / 500,000 content characters.
Invalid files leave the existing sessions intact and show an inline error.

Hover over a message on desktop (or focus its actions with the keyboard) to copy
its text. On touch devices, hold a bubble for 550 ms to open a Copy Text menu;
moving more than 10 px or releasing early cancels the hold. Clipboard operations
stay on the device and require browser clipboard support (HTTPS or localhost).
The most recent user message also offers Edit, including in the touch menu.
Edit moves the latest user message into the main composer and removes its old
reply. The normal Send arrow or Enter submits the revised text and streams a
fresh response; Shift+Enter adds a line. Earlier context and the message's image
are preserved. There is no separate inline editor or Save/Cancel toolbar.

## Desktop behavior port

The public backend now uses the same reasoning and voice rules as Jafai Desktop, adapted for a public operator:

- No personal name. The visitor is addressed as "you" or "the operator".
- The Desktop safety, voice, formatting, co-thinking, source-boundary, turn-taking, clarification, assessment, and Pattern Protocol rules are applied.
- The Desktop private name, local model, local vault, Agent Mode, tools, file access, screenshots, and source-code controls are not claimed by the public app.
- The public `knowledge/` files remain the only knowledge base. Private Desktop vault material is not copied.
- The public prompt keeps the deeper Desktop reasoning sections: Workshop, Breakthrough partner, Cross-referencing, Human reasoning, and the source boundary.
- Provenance questions name the basis, not the file. Jafai says whether an answer is from the public manuscript library, inference, general knowledge, or an attached document, without exposing file names, paths, or raw excerpts.
- The backend applies Desktop-style question cadence, casual/precise registers, and a deterministic rolling thread summary.
- Explicit example requests override the normal short-answer shape: "Give me 10 examples" returns ten numbered, concrete, plain-English examples instead of a mini-essay.
- `Pattern Protocol` uses the last N messages and sends a transcript-only prompt. It does not send the raw command.
- A PDF request produces Clean Markdown and opens the browser print dialog. The browser handles Save as PDF; Vercel does not write a file.
- The UI stays the existing one-chat surface. PDF and Pattern Protocol are commands, not new cards or buttons.
- Assistant messages use the same safe Markdown renderer as Desktop for bold labels, hyphen bullets, numbered lists, code blocks, and short subheadings.

The backend still uses DeepSeek Flash, SSE streaming, the existing request validation, and the same `DEEPSEEK_API_KEY` environment variable.

The local test suite has **54 passing tests**: `node --test`.

## Backend

The backend sends the active conversation's history, current message, and JAFAI system prompt to
`https://api.deepseek.com/v1/chat/completions` using `deepseek-flash`.
History accepts only `user` and `assistant` roles, with a maximum of
1,000 messages and 500,000 characters. Oversized history is rejected rather than
silently truncated; the provider's context limit still applies alongside the knowledge base.
The provider request times out after 25 seconds; the function allows 30 seconds.
No SDK or runtime dependencies are required (use a current Vercel Node.js runtime).

The paperclip selects one JPEG, PNG, GIF or WebP image (maximum 1 MiB).
FileReader converts it to a data URL; a preview and remove action appear before
sending. Image-only messages use a default structural-analysis prompt. Images
are saved with the local session and included in subsequent requests for context;
browser storage quota warnings still apply. Plain-text exports contain the text
conversation only and do not include image attachments.
The backend validates image MIME types, base64, signatures and size, then sends
OpenAI-compatible text/image_url blocks for user messages. Requests are limited
to 4,000,000 bytes to stay below Vercel's function payload limit; start a new chat
if accumulated images exceed this. No separate image storage service is used.
Selected images are sent to DeepSeek when the user sends the message.

The same paperclip accepts PDF and DOCX files up to 10 MB. PDF.js extracts PDF text and Mammoth extracts DOCX text in the browser, so the original file is never uploaded to the server. The extracted text is capped at 120,000 characters and sent as untrusted reference context on each turn until the document is removed. Scanned PDFs need OCR first. Legacy `.doc` files must be saved as `.docx`.

Run `node --test` to exercise the backend and frontend with mocked requests.

Store knowledge as UTF-8 `.txt` files directly inside `knowledge/`, then deploy
the updated files. DOCX, PDF and EPUB source books are converted to `.txt`; the
API reads only `.txt` files. The source PDFs and EPUBs stay local and are not
required by the deployment. There are currently 79 public text files. On each
request, the function builds a catalogue of the public files and retrieves the
most relevant excerpts for the current message and recent history. It does not
send the entire knowledge folder. Excerpt context is capped at roughly 24,000
characters. Blank files are skipped; unreadable files generate a warning without
preventing other files from loading. `vercel.json` includes `knowledge/**` in
the function bundle.

`jafai-logo.png` is a copy of the supplied `Image conpets/Jafai Logo.png`.
