# Esquema Supabase

La migración inicial crea los perfiles, roles, eventos, inscripciones, álbumes y fotos. La web podrá leer eventos publicados y álbumes publicados; solo las cuentas registradas como administradoras pueden crear o modificar contenido.

## Asignar el primer administrador

Primero crea la cuenta con el flujo de registro de Supabase Auth. Después, desde el SQL Editor del proyecto, asigna el rol a su correo:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'
from auth.users
where email = 'correo-del-administrador@example.com'
on conflict (user_id, role) do nothing;
```

La tabla de roles no admite escrituras desde la API pública. El alta inicial y los cambios de administrador se hacen desde un entorno de confianza.

## Inscripciones

Las cuentas autenticadas consultan sus propias inscripciones. Para apuntarse o cancelar, el cliente debe llamar a `register_for_event(event_id)` o `cancel_my_event_registration(event_id)`. La función de inscripción bloquea el evento mientras comprueba el aforo y evita duplicados.

Aplica `20261002000000_close_completed_events.sql` para cerrar también la inscripción en la base de datos cuando haya pasado el día del evento en horario de Madrid. La web marca esas operaciones como completadas y muestra cinco por página, de más recientes a más antiguas.

Después de la migración inicial, aplica `20261001020000_event_registration_summary.sql`: `get_event_registration_count(event_id)` permite consultar el total de un evento publicado y `get_event_participants(event_id)` devuelve solo nombres visibles a usuarios autenticados. No expone correos.

La migración `20261001020000_event_registration_summary.sql` añade el contador de inscritos (`get_event_registration_count`) y la lista autenticada de nombres (`get_event_participants`). La lista solo devuelve nombres visibles, nunca correos.

## Aprobación de miembros

Aplica también `20261001030000_member_approval.sql`. Los perfiles existentes quedan aprobados para no interrumpir cuentas actuales; cada registro nuevo empieza pendiente. El panel de administración permite aprobarlo como miembro y, en una acción posterior separada, promoverlo a administrador. La promoción exige email confirmado. La aprobación de miembro habilita inscripciones y consulta de asistentes, pero Supabase seguirá exigiendo confirmar el correo para iniciar sesión.

Aplica después `20261001040000_separate_member_admin_role.sql` para mantener separadas ambas acciones: `approve_member_request(user_id)` solo aprueba la pertenencia y `set_user_admin_role(user_id)` asigna el rol admin únicamente a un miembro ya aprobado y con email confirmado. El panel muestra ambas operaciones en la misma pestaña, pero en bloques distintos. No se concede acceso de escritura directo a la tabla de roles desde el navegador.

Para permitir que un administrador valide manualmente un correo, despliega la Edge Function `confirm-member-email` en el mismo proyecto: `supabase functions deploy confirm-member-email`. La función comprueba la sesión y el rol admin antes de llamar a Supabase Auth con la clave de servicio que Supabase proporciona en el entorno de la función. Nunca se debe enviar esa clave al navegador ni guardarla en el repositorio. Mantén activada la verificación de JWT de la función.

Esta acción marca el correo como confirmado en Auth, pero **no demuestra que la persona controle el buzón**: comprueba su identidad y correo por otro canal. Una confirmación manual también satisface la comprobación de correo para la promoción a admin, por lo que hay que verificarla especialmente antes de conceder ese rol. La validación no aprueba la pertenencia; son dos acciones separadas. Si falla la comunicación, vuelve a abrir el panel para comprobar el estado antes de reintentar. No es necesario desactivar la confirmación de correo para todos los usuarios.

## Datos de identidad

Antes de publicar la versión que los usa, aplica `20261003000000_member_identity.sql`. Añade nombre y apellidos al perfil privado; las cuentas existentes pueden completarlos desde su cuenta. El DNI es opcional y se introduce después de iniciar sesión, no durante el registro ni en los metadatos de Auth.

El DNI se guarda en una tabla separada: la API solo permite leerlo a usuarios con el rol administrador. Cada titular puede comprobar si ha guardado uno, sustituirlo o eliminarlo, sin consultar su valor. En la pestaña Miembros, el panel lo solicita al pulsar «Ver DNI». Los propietarios y operadores de la base de datos de Supabase mantienen acceso privilegiado, por lo que también deben protegerse sus cuentas, copias de seguridad y registros. No guardar DNI en logs ni en metadatos públicos. Antes de recogerlo en producción, revisar la información de privacidad, la finalidad, la base legal y el plazo de conservación aplicables.

La migración `20261004000000_admin_event_attendees.sql`, posterior a la de identidad, añade la lista privada de inscritos activos con nombre, apellidos y DNI, disponible únicamente para administradores. La lista se carga al desplegar el evento y se puede seleccionar para copiarla; al hacerlo, protege también el portapapeles y el lugar donde se pegue.

Para comprobar estos permisos, ejecuta `tests\identity-security.test.sql` con `psql` en una base PostgreSQL vacía y dedicada a pruebas; el script crea sus propios roles y datos ficticios y termina con `rollback`. No lo ejecutes en la base de producción.

En Supabase Auth > URL Configuration, configura `https://leg-ix.com` como Site URL y añade estos Redirect URLs: `https://leg-ix.com/**`, `https://www.leg-ix.com/**` y `http://localhost:3000/**`. El registro envía el enlace de confirmación de vuelta al mismo origen desde el que se registró el usuario. Para evitar límites del correo de prueba de Supabase al invitar a varios usuarios, configura un SMTP propio en Authentication > SMTP Settings.

La recuperación de contraseña también vuelve al origen desde el que se solicitó. Añade a los Redirect URLs el origen de cada entorno de desarrollo que se use, por ejemplo `http://127.0.0.1:39847/**` para la vista local actual.

## Roles de juego

Antes de publicar esta funcionalidad, aplica `20261007000000_member_game_roles.sql`, después de las migraciones anteriores. Añade `profiles.game_roles`: cada usuario puede elegir varios roles (Fusilero, DMR, Francotirador, Apoyo, Sanitario, Operador de radio y TL / Team Leader) al registrarse y modificarlos desde Mi cuenta. La selección es opcional; las cuentas existentes empiezan sin roles.

El registro copia la selección desde los metadatos de Auth al perfil. Las modificaciones posteriores se guardan en el perfil, que es la fuente de verdad. El servidor rechaza valores ajenos al catálogo. Los roles de juego no conceden permisos de administración ni aprueban la pertenencia a la unidad; se mantienen los permisos de lectura y edición del perfil.

`tests\identity-security.test.sql` también comprueba el guardado de varios roles desde el registro y desde la cuenta, los valores inválidos y el aislamiento entre usuarios. Ejecútalo solo en una base PostgreSQL vacía de pruebas. La validación del catálogo en el cliente se comprueba con `node --import tsx --test tests\game-roles.test.ts`.

## Fotos

El bucket privado `mission-photos` permite leer únicamente fotos de álbumes publicados; los administradores también pueden leer borradores. Solo administradores pueden subir, modificar o borrar. El frontend deberá solicitar URLs firmadas para mostrar fotos publicadas. La base de datos guarda rutas relativas, no URLs firmadas ni claves secretas.

## Expedientes de eventos

Antes de habilitar los enlaces y mapas, aplica `20261005000000_event_briefings.sql`. El briefing, el enlace HTTP(S) y el mapa de un evento publicado son públicos: «expediente» describe únicamente su presentación. No incluyas información confidencial. El mapa admite JPG, PNG o WebP de hasta 10 MB.

El bucket privado `event-maps` permite obtener URLs firmadas solamente para mapas vinculados a eventos publicados; los administradores también pueden consultar borradores y son los únicos que pueden subir o borrar. Una URL firmada ya emitida puede seguir funcionando hasta una hora después de despublicar o borrar un evento; no la uses para información privada. Al borrar un evento se eliminan sus inscripciones; los álbumes y sus fotos se conservan desvinculados.

Aplica después `20261006000000_event_map_library.sql` para habilitar la biblioteca reutilizable. Los mapas existentes de eventos se incorporan a ella automáticamente. Solo los administradores pueden consultar y gestionar el catálogo; un mapa se hace público cuando lo usa al menos un evento publicado. Quitar un mapa de un evento o borrar el evento no elimina el mapa. Un administrador puede borrarlo únicamente cuando no está vinculado a ningún evento, incluidos borradores y cancelados. La base de datos bloquea la eliminación mientras haya vínculos y Storage impide borrar archivos que aún pertenezcan al catálogo. Si falla la limpieza posterior al borrado del catálogo, el panel indica la ruta para revisarla en Storage. La conservación depende del servicio y de las copias de seguridad configuradas; no sustituye a una copia independiente.

Ejecuta `tests\event-briefings.test.sql` con `psql` únicamente en una base PostgreSQL vacía y dedicada a pruebas. El script instala un esquema de prueba y termina con `rollback`.

## Aplicar las migraciones

Desde la raíz del repositorio, inicializa y enlaza la CLI con el proyecto y ejecuta `supabase db push`; las migraciones se aplican en orden. También puedes ejecutar los archivos SQL en el SQL Editor de Supabase, empezando por la migración inicial y siguiendo por las migraciones de resumen de inscripciones, aprobación de miembros, separación del rol admin, cierre de operaciones completadas, datos de identidad, inscritos para administración, expedientes de eventos y biblioteca de mapas. No se añaden claves privilegiadas al repositorio: el frontend solo usa la URL y la clave pública.