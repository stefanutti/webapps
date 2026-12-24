const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pages = fs.readdirSync(root).filter((name) => name.endsWith('.html'));

/** The controls written in the page itself, leaving out those that its scripts make later. */
function controls(html) {
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/g, '');
  return [...markup.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)].map((match) => match[0]);
}

/*
 * When a browser rebuilds a page (reload in Firefox, a reopened tab, "back" after a while) it puts the
 * controls back as they were left, while the page starts afresh: a slider says 10 and the picture shows 3.
 */
for (const page of pages) {
  test(`${page} does not let the browser restore its controls`, () => {
    for (const tag of controls(fs.readFileSync(path.join(root, page), 'utf8'))) {
      if (/\btype="file"/.test(tag)) continue;
      assert.match(tag, /\bautocomplete="off"/, `${tag} needs autocomplete="off"`);
    }
  });
}
