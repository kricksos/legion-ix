const CONTACT_RECIPIENT = 'contact.leg.ix@gmail.com';

function contactResponse(result) {
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(event) {
  try {
    const fields = event && event.parameter;
    if (!fields) return contactResponse({ ok: false, error: 'invalid_request' });

    const name = String(fields.nombre || '').trim();
    const email = String(fields.email || '').trim();
    const message = String(fields.mensaje || '').trim();

    if (
      !name || name.length > 120 ||
      !email || email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
      !message || message.length > 5000
    ) {
      return contactResponse({ ok: false, error: 'invalid_request' });
    }

    MailApp.sendEmail({
      to: CONTACT_RECIPIENT,
      replyTo: email,
      subject: 'Nuevo mensaje desde la web Legion-IX',
      body: `Nombre: ${name}\nCorreo: ${email}\n\nMensaje:\n${message}`,
    });

    return contactResponse({ ok: true });
  } catch (error) {
    console.error('No se pudo enviar el mensaje de contacto:', error);
    return contactResponse({ ok: false, error: 'send_failed' });
  }
}
