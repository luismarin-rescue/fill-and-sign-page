# Fill and Sign: signer's page

The phone web page a signer opens from a text message. They sign, answer questions, review, and finish.
Plain HTML and ES modules: no framework, no build step, no CDN.

## Test locally

```
python3 -m http.server 8000
```

Then open http://localhost:8000/#demo (uses `tests/demo.json` and `tests/demo.pdf`, no server calls).
State screens: `#demo-state=done|waiting|canceled|expired|not_found|copy|copy_pending|copy_expired|error`.
Regenerate the demo PDF with `node tests/make-demo.js`.

Preview mode (`#preview`): the host app calls `window.fillAndSignPreview({form, boxes, pdf_base64, role, answers, signer})`. Nothing is sent.

## Tests

```
npm test
```
