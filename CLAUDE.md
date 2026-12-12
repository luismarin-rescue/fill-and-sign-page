# Signer's page

Phone page for Fill and Sign signers. Token comes from `location.hash` (`#t=<token>`), never a query string, never logged.

## Rules
- Plain JS ES modules, no framework, no build step, no CDN, no npm packages at runtime.
- All form logic (format checks, show-when, formulas, required, what to submit) lives only in `js/rules.js` and `js/formula.js`. Never copy it into screens.
- `js/place.js` (with `rules.js`, `formula.js`) draws the PDF and is shared with the server's finish function, which imports them from jsDelivr at a pinned commit of this repo to build the final signed PDF. Keep them free of DOM code. After changing any of the three: push, update the commit in `FillAndSign/supabase/functions/finish/index.ts`, redeploy finish.
- Every visible string lives in `js/i18n.js` (EN and ES). Question and option text comes from `questionText` / `optionLabel`.
- One file per screen, each under about 300 lines. Delete unused code. No `console.log`.
- Strict CSP in `index.html`: no inline scripts or style attributes (set `el.style` from JS instead).
- `npm test` must pass.

## File map
- `index.html`, `css/app.css`: shell, styles (light and dark, safe-area insets)
- `js/main.js`: start-up, routing, top bar, Back / Next
- `js/api.js`: server calls, photo uploads (full quality; HEIC/WebP re-encoded to JPEG 0.92)
- `js/steps/sign.js`, `questions.js`, `review.js`: the three steps
- `js/steps/start.js`: public link intro (`#p=<token>`): name, cell, email, then `public-form` start; main.js switches to the new `#t=` link and remembers it on the phone (localStorage) so reopening resumes
- `js/viewer.js`: View document sheet (place.js + pdf.js), Show me where
- `js/states.js`: done, waiting, canceled, expired, not found, copy screens
- `js/preview.js`: `#preview` and `#demo` loading
- `js/engine.js`: `#engine` for the Mac app (hidden web view): `build` (place.js) and `markup` (markup.js) return base64 PDFs
- `js/markup.js`: prints Mac markups (text, checks, images, whiteout, highlight, shapes) into pages; no DOM
- Box extras (W-9): `options[].spot` (choice checks that checkbox, set in `withFormulas`, never a question), `options[].code` (printed instead of the answer), `question_only` (not printed), `show_when.any`, `squares`, ssn/ein checks, cross-out = checkbox 4x wider than tall.
- `js/dom.js`: `h()` element builder
- `vendor/`: pdf-lib, pdf.js, Signature font. `tests/`: node tests, demo data

## Server contract
Base `https://lhwewacfuctnwgokcsto.supabase.co/functions/v1/`, POST JSON, no auth header.
- `open-form {token}` returns `{state}`: not_found, canceled, expired, copy_expired, open, submitted, copy.
  open/submitted add signer, signers, form, boxes, answers, photo_urls, images, document_url. copy has final_pdf_url (10-minute download link, null = still preparing; the Download button asks again on each tap).
- `submit {token, action:"photo_urls", photos:{key:count}}` returns `{uploads:{key:[{path,url}]}}`; PUT each file to its url.
- `submit {token, action:"photo_urls", photos:{key:count}, files:{key:["pdf"|"jpg"|"png"]}}`: file boxes get upload links too.
- `submit {token, action:"submit", answers, photos:{key:[path]}, files:{key:[{path,name}]}, consent:true, signature, initials}` returns `{state:"submitted"|"copy"}`. No consent = 400 consent_required.
- `public-form {ptoken, action:"info"}` returns `{state: open|closed|not_found, form}`; `{ptoken, action:"start", first, last, cell, email, website}` returns `{state:"open", token}`, or 400 `{error:"bad_input", fields}`, 429 `{error:"too_many"}`, 409 `{state:"closed"}`. `website` is a hidden bot trap.
- Errors are `{error}`; 409 with `{state}` means the link changed: reload.
