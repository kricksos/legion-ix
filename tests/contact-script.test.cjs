const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const script = readFileSync(join(__dirname, '..', 'google-apps-script', 'Contact.gs'), 'utf8');

function setup(sendEmail) {
  const errors = [];
  const context = {
    MailApp: { sendEmail },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
    },
    console: { error: (...args) => errors.push(args) },
  };
  vm.createContext(context);
  vm.runInContext(script, context);
  return { post: (parameter) => JSON.parse(context.doPost({ parameter }).text), errors };
}

test('sends the message to the contact address and replies to the visitor', () => {
  let email;
  const { post } = setup((message) => { email = message; });
  const result = post({ nombre: ' Visitante ', email: 'visitor@example.com', mensaje: ' Hola ' });

  assert.equal(result.ok, true);
  assert.equal(email.to, 'contact.leg.ix@gmail.com');
  assert.equal(email.replyTo, 'visitor@example.com');
  assert.match(email.body, /Nombre: Visitante/);
  assert.match(email.body, /Mensaje:\nHola/);
});

test('rejects invalid input without sending mail', () => {
  const { post } = setup(() => assert.fail('Unexpected email'));
  for (const fields of [
    { nombre: ' ', email: 'visitor@example.com', mensaje: 'Hola' },
    { nombre: 'Visitante', email: 'visitor@example.com\nother@example.com', mensaje: 'Hola' },
    { nombre: 'Visitante', email: 'visitor@example.com', mensaje: 'x'.repeat(5001) },
  ]) {
    assert.equal(post(fields).ok, false);
  }
});

test('reports mail delivery failures instead of confirming success', () => {
  const { post, errors } = setup(() => { throw new Error('quota exceeded'); });
  const result = post({ nombre: 'Visitante', email: 'visitor@example.com', mensaje: 'Hola' });

  assert.equal(result.ok, false);
  assert.equal(result.error, 'send_failed');
  assert.equal(errors.length, 1);
});
