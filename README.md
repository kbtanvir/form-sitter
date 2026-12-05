# Form Sitter

An assistant for tedious web forms: it proposes a value for each field, you approve the ones you want, and it fills only those. You press submit.

![Form Sitter reading a local demo form, then filling only the approved fields](docs/demo.gif)

*Recorded by the end-to-end test in headless Firefox, in offline mode, with a made-up profile. The page and the sidebar are captured separately and placed side by side. City is left unapproved, so it stays empty and is marked "skipped".*

## Quick start

You need Node 22.9 or newer and Firefox 140 or newer.

```sh
git clone https://github.com/kbtanvir/form-sitter.git
cd form-sitter
npm install && npm run build
npm start
```

Then, in Firefox:

1. Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on…** and pick `extension/dist/manifest.json`.
2. Open http://localhost:38400/demo.
3. Open the sidebar from the toolbar button (or View → Sidebar → Form Sitter).
4. Press **Read form**, tick the values you want, press **Fill approved**.

Firefox drops a temporary add-on when it closes.

### Using Claude

Without a key the server runs in **offline mode**: it matches field labels to profile entries with a few fixed rules. To have Claude write the proposals, you need an Anthropic API key. The server reads it from the environment:

```sh
cp .env.example .env    # then set ANTHROPIC_API_KEY
npm start
```

API calls are billed to your account. The default model is `claude-sonnet-5-5`; set `FORM_SITTER_MODEL` to change it.

### Your profile

Copy `examples/sample-profile.json` to `profile.json` and edit it. `profile.json` and `.env` are ignored by git.

## How it works

```mermaid
sequenceDiagram
    actor You
    participant S as Sidebar (extension)
    participant P as Open page
    participant L as Local server
    participant C as Claude API (optional)
    You->>S: Read form
    S->>P: list empty fields
    P-->>S: labels, types, options
    S->>L: field list and page title
    L->>C: profile, title, fields
    C-->>L: proposed values
    L-->>S: proposals that fit the fields
    S-->>You: each one unticked, editable
    You->>S: tick, then Fill approved
    S->>P: approved values only
    You->>P: check and submit
```

## Design decisions: the safety model

What the program does:

- Lists the labels, types and options of visible fields.
- Proposes text for empty fields.
- Puts ticked values into text, email, phone, URL, number, textarea and dropdown fields.

What its code does not do:

- Send the page's HTML or current field values to the server.
- Change a field you have not ticked.
- Click, press keys or submit a form.
- Propose for password, file, checkbox, radio, hidden or card-number fields.
- Overwrite a field that already holds something else.

How that is held:

- **Approval is per field.** Every proposal starts unticked. Editing a value unticks it.
- **A proposal is only text.** The model gets no tools and cannot act on the page. The only code that writes to a page is `extension/src/fill/fill.js`, which receives the ticked values.
- **Never submit is tested.** `tests/no-submit.test.mjs` scans the extension source for clicks, key events and submit calls, and limits which functions may be injected. It guards against regressions; it is not a proof.
- **The page is untrusted.** Labels come from the website, so the prompt tells Claude to treat them as data. That alone is no guarantee, so the server also drops replies for unknown fields and values that are not among a dropdown's options. A hostile page could still use a label to ask for profile data. Read what you tick.
- **Fill checks the target again.** If the tab or address changed since the read, or a field's label no longer matches, nothing is put there.
- **Key and profile stay in the local server.** It listens on 127.0.0.1, checks the Host header, and refuses requests from web page origins. Other programs on your machine, and other Firefox extensions, are not blocked.

### What leaves your machine

In offline mode, nothing is sent out by this program. In Claude mode, your **whole profile**, the page title and the field list go to the Anthropic API. Keep out of the profile anything you would not send.

## Current limits

- Firefox only. The add-on is loaded temporarily and is not signed.
- The add-on asks for access to all sites, so it can read whichever form you are on. It reads a page only when you press a button.
- Standard `input`, `textarea` and `select` fields in the top page only. No rich text editors, iframes, shadow DOM or custom dropdowns.
- Fields without a label, ARIA label, placeholder or name are skipped.
- Filling fires `input` and `change` events. A site that saves or acts on those events will do so.
- The Claude path is tested against a local stand-in for the API, not against the live service.
- The end-to-end test drives the sidebar page in its own window, not docked in Firefox's sidebar.
- One profile. No history or accounts.

## Tests

```sh
npm test           # safety checks and server tests
npm run typecheck
npm run e2e        # needs Python 3, Firefox, geckodriver and ffmpeg; rewrites docs/demo.*
```

## Stack

TypeScript, React, Vite, Firefox WebExtensions (Manifest V3), Node, Express, Anthropic TypeScript SDK, Zod.

## License

[MIT](LICENSE)
