# Formulario de contacto

El formulario envía los mensajes a `contact.leg.ix@gmail.com` mediante Google Apps Script. El destinatario es fijo en el script; la dirección del visitante se usa como dirección de respuesta.

## Configuración

La integración necesita una aplicación web de Google Apps Script publicada y autorizada para enviar correo desde la cuenta de contacto. Debe ejecutarse como la cuenta propietaria y permitir el acceso público.

1. Añade `VITE_CONTACT_SCRIPT_URL="URL_PUBLICA_DEL_SCRIPT"` a `.env.local` y reinicia Vite. La URL debe terminar en `/exec`; el formulario permanece desactivado hasta que se configura.
2. Para la web publicada, configura la misma variable de entorno en Vercel y vuelve a desplegar.
3. Envía un mensaje de prueba desde la web y confirma que llega al buzón y que se puede responder al remitente.

Si modificas el script, publica una nueva versión de la implementación. La aplicación web es pública y puede recibir spam; Google aplica cuotas de envío a la cuenta.
