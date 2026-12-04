import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Check, ChevronDown, ImagePlus, LoaderCircle, Pencil, ShieldCheck, Trash2, Upload, UsersRound, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { eventsChangedEvent, isEventCompleted, isSafeEventUrl } from '../lib/events';
import { supabase } from '../lib/supabase';

type PanelTab = 'events' | 'maps' | 'albums' | 'members';
type EventStatus = 'draft' | 'published' | 'cancelled';
const eventTitlePrefix = 'Operación - ';

interface EventRow {
  id: string;
  title: string;
  description: string;
  starts_at: string | null;
  location_name: string;
  capacity: number | null;
  status: EventStatus;
  event_url: string;
  map_path: string | null;
}

interface EventMap {
  id: string;
  name: string;
  storage_path: string;
}

interface AlbumRow {
  id: string;
  title: string;
  description: string;
  status: 'draft' | 'published' | 'archived';
  created_at: string;
  occurred_on: string | null;
  event_id: string | null;
}

interface MemberRequest {
  user_id: string;
  display_name: string;
  email: string;
  created_at: string;
  email_confirmed: boolean;
  is_admin?: boolean;
  first_name: string;
  last_name: string;
}

interface EventAttendee {
  first_name: string;
  last_name: string;
  display_name: string;
  document: string | null;
}

function isEventAttendee(value: unknown): value is EventAttendee {
  return typeof value === 'object' && value !== null
    && 'first_name' in value && typeof value.first_name === 'string'
    && 'last_name' in value && typeof value.last_name === 'string'
    && 'display_name' in value && typeof value.display_name === 'string'
    && 'document' in value && (typeof value.document === 'string' || value.document === null);
}

function EventAttendeeList({ eventId, eventTitle }: { eventId: string; eventTitle: string }) {
  const [attendees, setAttendees] = useState<EventAttendee[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState(false);
  const listRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!supabase) {
      setError('No se puede consultar la lista: Supabase no está configurado.');
      return;
    }

    const controller = new AbortController();
    setAttendees(null);
    setError('');
    void (async () => {
      try {
        const { data, error: requestError } = await supabase
          .rpc('get_admin_event_attendees', { p_event_id: eventId })
          .abortSignal(controller.signal);
        if (requestError) throw requestError;
        if (!Array.isArray(data) || !data.every(isEventAttendee)) {
          throw new Error('Respuesta de inscritos no válida.');
        }
        if (!controller.signal.aborted) setAttendees(data);
      } catch {
        if (!controller.signal.aborted) setError('No se pudo cargar la lista. Comprueba la conexión y la configuración de Supabase.');
      }
    })();

    return () => { controller.abort(); };
  }, [eventId, attempt]);

  const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
  const lines = attendees?.map((attendee, index) => {
    const firstName = clean(attendee.first_name);
    const lastName = clean(attendee.last_name);
    const name = [firstName, lastName].filter(Boolean).join(' ');
    const displayName = clean(attendee.display_name);
    const label = firstName && lastName
      ? name
      : name ? `${name} (nombre o apellidos incompletos)` : `${displayName || 'Usuario'} (nombre no facilitado)`;
    return `${index + 1}. - ${label} - ${clean(attendee.document ?? '') || 'DNI no facilitado'}`;
  }) ?? [];

  return (
    <div id={`event-attendees-${eventId}`} className="mt-3 border border-outline-variant bg-surface-container-lowest p-3">
      {error ? (
        <>
          <p role="alert" className="font-body text-sm text-red-200">{error}</p>
          <button type="button" onClick={() => setAttempt((current) => current + 1)} className="mt-3 font-mono text-[10px] font-bold uppercase tracking-widest text-primary-container underline underline-offset-4">Reintentar</button>
        </>
      ) : !attendees ? (
        <p role="status" className="font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Cargando inscritos...</p>
      ) : attendees.length === 0 ? (
        <p className="font-body text-sm text-on-surface-variant">No hay inscripciones activas.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <label htmlFor={`event-attendee-list-${eventId}`} className="font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">
            Inscritos: {attendees.length}
          </label>
          <textarea id={`event-attendee-list-${eventId}`} ref={listRef} readOnly rows={Math.min(Math.max(lines.length, 3), 10)} value={lines.join('\n')} aria-label={`Lista de inscritos de ${eventTitle}`} className="w-full resize-y border border-outline-variant bg-surface px-3 py-2 font-body text-sm leading-relaxed text-on-surface outline-none focus:border-primary-container" />
          <button type="button" onClick={() => { listRef.current?.select(); setSelected(true); }} className="min-h-10 border border-primary-container px-3 font-mono text-[9px] font-bold uppercase tracking-widest text-primary-container hover:bg-primary-container hover:text-on-primary">
            Seleccionar lista
          </button>
          {selected && <p role="status" className="font-body text-xs text-on-surface-variant">Lista seleccionada. Puedes copiarla y compartirla de forma segura.</p>}
        </div>
      )}
    </div>
  );
}

function EventAttendees({ event }: { event: EventRow }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={expanded} aria-controls={`event-attendees-${event.id}`} onClick={() => setExpanded((current) => !current)} className="mt-3 inline-flex min-h-9 items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-widest text-primary-container hover:text-primary">
        <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        {expanded ? 'Ocultar inscritos' : 'Ver inscritos'}
        <span className="sr-only"> de {event.title}</span>
      </button>
      {expanded && <EventAttendeeList eventId={event.id} eventTitle={event.title} />}
    </>
  );
}

function MapPreview({ map }: { map: EventMap }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !supabase) return;
    let active = true;
    setUrl('');
    setError('');
    setLoading(true);
    void supabase.storage.from('event-maps').createSignedUrl(map.storage_path, 3600).then(({ data, error: signedError }) => {
      if (!active) return;
      if (signedError || !data?.signedUrl) setError('No se pudo cargar el mapa. Cierra y vuelve a abrir la vista para reintentar.');
      else setUrl(data.signedUrl);
      setLoading(false);
    }).catch(() => {
      if (active) {
        setError('No se pudo cargar el mapa. Cierra y vuelve a abrir la vista para reintentar.');
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [open, map.storage_path]);

  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} aria-controls={`map-preview-${map.id}`} onClick={() => setOpen((current) => !current)} className="min-h-9 font-mono text-[9px] font-bold uppercase tracking-widest text-primary-container underline underline-offset-4">
        {open ? 'Ocultar mapa' : 'Ver mapa'}<span className="sr-only"> {map.name}</span>
      </button>
      {open && <div id={`map-preview-${map.id}`}>
        {loading && <p role="status" className="font-body text-sm text-on-surface-variant">Cargando mapa...</p>}
        {error && <p role="alert" className="font-body text-sm text-red-200">{error}</p>}
        {url && <img src={url} alt={`Mapa ${map.name}`} onError={() => { setUrl(''); setError('No se pudo mostrar el mapa. Cierra y vuelve a abrir la vista para reintentar.'); }} className="mt-2 max-h-80 w-full border border-outline-variant object-contain" />}
      </div>}
    </div>
  );
}

function MemberDocument({ userId }: { userId: string }) {
  const [shown, setShown] = useState(false);
  const [document, setDocument] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => { request.current?.abort(); }, []);

  const toggle = async () => {
    if (shown) {
      setShown(false);
      setDocument(null);
      return;
    }
    if (!supabase) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const { data, error: documentError } = await supabase
        .from('member_identity_documents')
        .select('document')
        .eq('user_id', userId)
        .abortSignal(controller.signal)
        .maybeSingle();
      if (documentError) throw documentError;
      if (!controller.signal.aborted) {
        setDocument(data?.document ?? null);
        setShown(true);
      }
    } catch {
      if (!controller.signal.aborted) setError('No se pudo consultar el DNI.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return (
    <div className="mt-2">
      <button type="button" disabled={loading} onClick={() => void toggle()} className="font-mono text-[9px] font-bold uppercase tracking-widest text-primary-container underline underline-offset-4 disabled:opacity-50">
        {loading ? 'Consultando...' : shown ? 'Ocultar DNI' : 'Ver DNI'}
      </button>
      {shown && <p className="mt-1 break-all font-body text-sm text-on-surface">DNI: {document ?? 'No facilitado'}</p>}
      {error && <p role="alert" className="mt-1 font-body text-sm text-red-200">{error}</p>}
    </div>
  );
}

function makeSlug(value: string) {
  const slug = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'operacion'}-${crypto.randomUUID().slice(0, 8)}`;
}

function getErrorMessage(error: unknown) {
  return typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
    ? error.message : 'No se pudo completar la operación.';
}

function memberName(member: MemberRequest) {
  const name = [member.first_name, member.last_name].filter(Boolean).join(' ').trim();
  return member.first_name && member.last_name ? name : name ? `${name} (incompleto)` : 'No facilitados';
}

function toDateTimeLocal(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function AdminPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<PanelTab>('events');
  const [events, setEvents] = useState<EventRow[]>([]);
  const [maps, setMaps] = useState<EventMap[]>([]);
  const [mapLibraryError, setMapLibraryError] = useState('');
  const [mapLibraryAvailable, setMapLibraryAvailable] = useState(false);
  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [memberRequests, setMemberRequests] = useState<MemberRequest[]>([]);
  const [approvedMembers, setApprovedMembers] = useState<MemberRequest[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [eventTitle, setEventTitle] = useState(eventTitlePrefix);
  const [eventDate, setEventDate] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDescription, setEventDescription] = useState('');
  const [eventCapacity, setEventCapacity] = useState('');
  const [eventStatus, setEventStatus] = useState<EventStatus>('published');
  const [eventUrl, setEventUrl] = useState('');
  const [selectedMapPath, setSelectedMapPath] = useState('');
  const [mapName, setMapName] = useState('');
  const [mapFile, setMapFile] = useState<File | null>(null);
  const [mapInputKey, setMapInputKey] = useState(0);
  const [eventDetailsAvailable, setEventDetailsAvailable] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [albumTitle, setAlbumTitle] = useState('');
  const [albumDate, setAlbumDate] = useState('');
  const [albumDescription, setAlbumDescription] = useState('');
  const [albumEventId, setAlbumEventId] = useState('');
  const [albumStatus, setAlbumStatus] = useState<AlbumRow['status']>('published');
  const [editingAlbumId, setEditingAlbumId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);

  useEffect(() => {
    if (!open || !isAdmin || !supabase) return;

    let active = true;
    setLoading(true);
    setError('');
    setEvents([]);
    setMaps([]);
    setMapLibraryAvailable(false);
    setMapLibraryError('');
    setEventDetailsAvailable(false);

    async function loadRecords() {
      if (!supabase) return;
      const client = supabase;
      async function loadMaps() {
        const allMaps: EventMap[] = [];
        const pageSize = 500;
        for (let offset = 0; ; offset += pageSize) {
          const result = await client.from('event_maps').select('id,name,storage_path').order('name').order('id').range(offset, offset + pageSize - 1);
          if (result.error) return { maps: [], error: result.error };
          allMaps.push(...result.data);
          if (result.data.length < pageSize) return { maps: allMaps, error: null };
        }
      }

      const [extendedEvents, albumResult, mapResult] = await Promise.all([
        supabase.from('events').select('id,title,description,starts_at,location_name,capacity,status,event_url,map_path').order('created_at', { ascending: false }),
        supabase.from('albums').select('id,title,description,status,created_at,occurred_on,event_id').order('created_at', { ascending: false }),
        loadMaps(),
      ]);

      const detailsAvailable = !extendedEvents.error;
      const eventResult = extendedEvents.error?.code === '42703'
        ? await supabase.from('events').select('id,title,description,starts_at,location_name,capacity,status').order('created_at', { ascending: false })
        : extendedEvents;
      if (eventResult.error) throw eventResult.error;
      if (albumResult.error) throw albumResult.error;
      if (!active) return;
      setEventDetailsAvailable(detailsAvailable);
      if (mapResult.error) {
        setMapLibraryError(
          mapResult.error.code === '42P01' || mapResult.error.code === 'PGRST205'
            ? 'La biblioteca necesita la migración de mapas en Supabase.'
            : `No se pudo cargar la biblioteca de mapas: ${getErrorMessage(mapResult.error)}`,
        );
      } else {
        setMaps(mapResult.maps);
        setMapLibraryAvailable(true);
      }
      setEvents((eventResult.data ?? []).map((event) => ({
        ...event,
        event_url: 'event_url' in event ? event.event_url : '',
        map_path: 'map_path' in event ? event.map_path : null,
      })) as EventRow[]);
      setAlbums((albumResult.data ?? []) as AlbumRow[]);
    }

    void loadRecords().catch((loadError: unknown) => {
      if (active) setError(getErrorMessage(loadError));
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [open, isAdmin]);

  useEffect(() => {
    if (!open || !isAdmin || !supabase || tab !== 'members') return;

    let active = true;
    setMembersLoading(true);
    setError('');
    void (async () => {
      try {
        const [requestResult, memberResult] = await Promise.all([
          supabase.rpc('get_pending_member_requests'),
          supabase.rpc('get_approved_members'),
        ]);
        if (requestResult.error) throw requestResult.error;
        if (memberResult.error) throw memberResult.error;
        const requests = (requestResult.data ?? []) as MemberRequest[];
        const members = (memberResult.data ?? []) as MemberRequest[];
        const ids = [...new Set([...requests, ...members].map((member) => member.user_id))];
        const batches = Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) => ids.slice(index * 100, index * 100 + 100));
        const profileResults = await Promise.all(batches.map((batch) =>
          supabase.from('profiles').select('id,first_name,last_name').in('id', batch),
        ));
        if (profileResults.some((result) => result.error)) throw new Error('No se pudieron cargar los nombres. Comprueba la configuración de la base de datos.');
        if (active) {
          const names = new Map(profileResults.flatMap((result) => result.data ?? []).map((profile) => [profile.id, profile]));
          const withNames = (members: MemberRequest[]) => members.map((member) => ({
            ...member,
            first_name: names.get(member.user_id)?.first_name ?? '',
            last_name: names.get(member.user_id)?.last_name ?? '',
          }));
          setMemberRequests(withNames(requests));
          setApprovedMembers(withNames(members));
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      } finally {
        if (active) setMembersLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [open, isAdmin, tab]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (keyboardEvent: KeyboardEvent) => {
      if (keyboardEvent.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, submitting]);

  const handleApproveMember = async (userId: string) => {
    if (!supabase) return;
    setSubmitting(true);
    setNotice('');
    setError('');

    try {
      const { error: approvalError } = await supabase.rpc('approve_member_request', { p_user_id: userId });
      if (approvalError) throw approvalError;
      const approvedMember = memberRequests.find((request) => request.user_id === userId);
      if (approvedMember) setApprovedMembers((members) => [{ ...approvedMember, is_admin: false }, ...members]);
      setMemberRequests((current) => current.filter((request) => request.user_id !== userId));
      setNotice(approvedMember?.email_confirmed
        ? 'Miembro aprobado. Puedes asignarle el rol admin desde la lista de miembros.'
        : 'Miembro aprobado. El correo sigue pendiente de confirmación para poder iniciar sesión.');
    } catch (approvalError) {
      const message = getErrorMessage(approvalError);
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmMemberEmail = async (member: MemberRequest) => {
    if (!supabase) {
      setError('Supabase no está configurado.');
      return;
    }
    if (!window.confirm(`¿Validar manualmente el correo ${member.email} de ${memberName(member)}?\n\nEsto permitirá iniciar sesión sin que el usuario confirme su correo. No verifica que le pertenezca: compruébalo por otro medio. La aprobación como miembro es independiente.`)) return;
    setSubmitting(true);
    setNotice('');
    setError('');
    try {
      const { data, error: confirmationError } = await supabase.functions.invoke('confirm-member-email', {
        body: { user_id: member.user_id },
      });
      if (confirmationError) throw confirmationError;
      if (data?.confirmed !== true) throw new Error('La respuesta de confirmación no es válida.');
      const confirmed = (current: MemberRequest[]) => current.map((item) =>
        item.user_id === member.user_id ? { ...item, email_confirmed: true } : item,
      );
      setMemberRequests(confirmed);
      setApprovedMembers(confirmed);
      setNotice('Correo validado manualmente. La aprobación como miembro se gestiona por separado.');
    } catch (confirmationError) {
      console.error('No se pudo confirmar el correo:', confirmationError);
      setError('No se pudo confirmar el resultado. Comprueba que la función de Supabase esté desplegada y vuelve a abrir el panel antes de reintentar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePromoteMember = async (userId: string) => {
    if (!supabase) return;
    setSubmitting(true);
    setNotice('');
    setError('');

    try {
      const { error: promotionError } = await supabase.rpc('set_user_admin_role', { p_user_id: userId });
      if (promotionError) throw promotionError;
      setApprovedMembers((current) => current.map((member) => member.user_id === userId ? { ...member, is_admin: true } : member));
      setNotice('Rol admin asignado.');
    } catch (promotionError) {
      const message = getErrorMessage(promotionError);
      setError(message.includes('email_not_confirmed') ? 'Debe confirmar el correo antes de recibir el rol admin.' : message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEvent = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    if (!supabase) return;
    setSubmitting(true);
    setNotice('');
    setError('');

    const eventId = editingEventId ?? crypto.randomUUID();
    const original = events.find((event) => event.id === editingEventId);
    try {
      if (editingEventId && !original) throw new Error('El evento ya no está en la lista. Cierra y vuelve a abrir el panel.');
      if (eventUrl.trim() && !isSafeEventUrl(eventUrl.trim())) throw new Error('Introduce una URL válida que empiece por http:// o https://.');
      if (mapLibraryAvailable && selectedMapPath && !maps.some((map) => map.storage_path === selectedMapPath)) {
        throw new Error('El mapa seleccionado ya no está disponible. Vuelve a abrir el panel.');
      }

      const eventValues = {
        title: eventTitle.trim(),
        description: eventDescription.trim(),
        starts_at: eventDate ? new Date(eventDate).toISOString() : null,
        location_name: eventLocation.trim(),
        capacity: eventCapacity ? Number(eventCapacity) : null,
        status: eventStatus,
        ...(eventDetailsAvailable ? {
          event_url: eventUrl.trim(),
          map_path: mapLibraryAvailable ? selectedMapPath || null : original?.map_path ?? null,
        } : {}),
      };

      if (editingEventId) {
        let query = supabase.from('events').update(eventValues).eq('id', editingEventId);
        if (eventDetailsAvailable) query = original?.map_path ? query.eq('map_path', original.map_path) : query.is('map_path', null);
        const { data, error: updateError } = await query.select('id').maybeSingle();
        if (updateError) throw updateError;
        if (!data) throw new Error('El evento ha cambiado o ya no existe. Cierra y vuelve a abrir el panel.');
      } else {
        const { error: insertError } = await supabase.from('events').insert({
          ...eventValues,
          id: eventId,
          slug: makeSlug(eventTitle),
        });
        if (insertError) throw insertError;
      }

      const savedEvent: EventRow = {
        ...eventValues,
        id: eventId,
        event_url: eventDetailsAvailable ? eventUrl.trim() : '',
        map_path: eventDetailsAvailable ? (mapLibraryAvailable ? selectedMapPath || null : original?.map_path ?? null) : null,
      };
      setEvents((current) => editingEventId
        ? current.map((event) => event.id === eventId ? savedEvent : event)
        : [savedEvent, ...current]);
      handleCancelEventEdit();
      window.dispatchEvent(new Event(eventsChangedEvent));
      setNotice(editingEventId ? 'Operación actualizada.' : 'Operación guardada.');
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEvent = async (event: EventRow) => {
    if (!supabase) return;
    if (event.map_path && !mapLibraryAvailable) {
      setError('No se puede borrar este evento hasta que esté disponible la biblioteca, para conservar su mapa.');
      return;
    }
    if (!window.confirm(`¿Borrar «${event.title}»? Se eliminarán también todas sus inscripciones. Los álbumes se conservarán desvinculados y el mapa seguirá en la biblioteca. Esta acción no se puede deshacer.`)) return;
    setSubmitting(true);
    setNotice('');
    setError('');
    try {
      let query = supabase.from('events').delete().eq('id', event.id);
      if (eventDetailsAvailable) query = event.map_path ? query.eq('map_path', event.map_path) : query.is('map_path', null);
      const { data, error: deleteError } = await query.select('id').maybeSingle();
      if (deleteError) throw deleteError;
      if (!data) throw new Error('El evento ha cambiado o ya no existe. Cierra y vuelve a abrir el panel.');
      setEvents((current) => current.filter((item) => item.id !== event.id));
      setAlbums((current) => current.map((album) => album.event_id === event.id ? { ...album, event_id: null } : album));
      if (albumEventId === event.id) setAlbumEventId('');
      if (editingEventId === event.id) handleCancelEventEdit();
      window.dispatchEvent(new Event(eventsChangedEvent));
      setNotice('Operación e inscripciones eliminadas. Los álbumes y el mapa se conservan.');
    } catch (deleteError) {
      setError(`No se pudo confirmar el borrado: ${getErrorMessage(deleteError)}. Vuelve a abrir el panel para comprobarlo.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveMap = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    if (!supabase || !mapLibraryAvailable || !mapFile) return;
    setSubmitting(true);
    setNotice('');
    setError('');
    const mapId = crypto.randomUUID();
    let path: string | null = null;
    let insertAttempted = false;
    try {
      if (!mapName.trim()) throw new Error('Introduce un nombre para el mapa.');
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mapFile.type) || mapFile.size > 10 * 1024 * 1024) {
        throw new Error('El mapa debe ser una imagen JPG, PNG o WebP de hasta 10 MB.');
      }
      const extension = mapFile.type === 'image/jpeg' ? 'jpg' : mapFile.type === 'image/png' ? 'png' : 'webp';
      path = `${mapId}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('event-maps').upload(path, mapFile, { contentType: mapFile.type });
      if (uploadError) throw uploadError;
      const map = { id: mapId, name: mapName.trim(), storage_path: path };
      insertAttempted = true;
      const { error: insertError } = await supabase.from('event_maps').insert(map);
      if (insertError) throw insertError;
      setMaps((current) => [...current, map].sort((a, b) => a.name.localeCompare(b.name, 'es')));
      setMapName('');
      setMapFile(null);
      setMapInputKey((key) => key + 1);
      setNotice('Mapa guardado en la biblioteca. Ya puedes seleccionarlo en un evento.');
    } catch (saveError) {
      let message = getErrorMessage(saveError);
      if (path && insertAttempted) {
        message += ` No se pudo confirmar el registro; la imagen ${path} se ha conservado. Vuelve a abrir el panel y revisa la biblioteca y Storage antes de reintentar.`;
      } else if (path) {
        try {
          const { data, error: cleanupError } = await supabase.storage.from('event-maps').remove([path]);
          if (cleanupError || !data?.some((item) => item.name === path)) message += ` No se pudo confirmar la limpieza de ${path}; revisa Storage.`;
        } catch {
          message += ` No se pudo limpiar ${path}; revisa Storage.`;
        }
      }
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMap = async (map: EventMap) => {
    if (!supabase || !mapLibraryAvailable) return;
    if (events.some((event) => event.map_path === map.storage_path)) {
      setError('El mapa está vinculado a un evento. Desvincúlalo antes de borrarlo.');
      return;
    }
    if (!window.confirm(`¿Eliminar el mapa «${map.name}» de la biblioteca? Esta acción no se puede deshacer.`)) return;
    setSubmitting(true);
    setNotice('');
    setError('');
    let deleted = false;
    try {
      const { data, error: deleteError } = await supabase.from('event_maps').delete().eq('id', map.id).select('id').maybeSingle();
      if (deleteError?.code === '23503') throw new Error('El mapa está vinculado a un evento. Desvincúlalo antes de borrarlo.');
      if (deleteError) throw deleteError;
      if (!data) throw new Error('El mapa ya no está disponible. Cierra y vuelve a abrir el panel.');
      deleted = true;
      setMaps((current) => current.filter((item) => item.id !== map.id));
      if (selectedMapPath === map.storage_path) setSelectedMapPath('');
      const { data: removed, error: cleanupError } = await supabase.storage.from('event-maps').remove([map.storage_path]);
      if (cleanupError || !removed?.some((item) => item.name === map.storage_path)) {
        throw new Error(`No se pudo confirmar la eliminación de la imagen ${map.storage_path}; revisa Storage.`);
      }
      setNotice('Mapa eliminado de la biblioteca.');
    } catch (deleteError) {
      setError(deleted
        ? `El mapa se retiró de la biblioteca, pero no se pudo completar la limpieza. ${getErrorMessage(deleteError)}`
        : getErrorMessage(deleteError));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAlbum = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    if (!supabase || (!editingAlbumId && photos.length === 0)) return;
    setSubmitting(true);
    setNotice('');
    setError('');

    if (editingAlbumId) {
      try {
        const { error: updateError } = await supabase.from('albums').update({
          title: albumTitle.trim(),
          description: albumDescription.trim(),
          occurred_on: albumDate || null,
          event_id: albumEventId || null,
          status: albumStatus,
        }).eq('id', editingAlbumId);
        if (updateError) throw updateError;

        setEditingAlbumId(null);
        setAlbumTitle('');
        setAlbumDate('');
        setAlbumDescription('');
        setAlbumEventId('');
        setAlbumStatus('published');
        setNotice('Expediente actualizado.');
        const { data, error: refreshError } = await supabase.from('albums').select('id,title,description,status,created_at,occurred_on,event_id').order('created_at', { ascending: false });
        if (refreshError) throw refreshError;
        setAlbums((data ?? []) as AlbumRow[]);
      } catch (updateError) {
        setError(getErrorMessage(updateError));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    let albumId: string | null = null;
    const uploadedPaths: string[] = [];

    try {
      const { data: album, error: albumError } = await supabase
        .from('albums')
        .insert({
          title: albumTitle.trim(),
          slug: makeSlug(albumTitle),
          description: albumDescription.trim(),
          occurred_on: albumDate || null,
          event_id: albumEventId || null,
          status: 'draft',
        })
        .select('id')
        .single();

      if (albumError) throw albumError;
      albumId = album.id;

      for (const [sortOrder, photo] of photos.entries()) {
        const safeName = photo.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-');
        const storagePath = `${album.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from('mission-photos').upload(storagePath, photo, {
          contentType: photo.type,
          upsert: false,
        });
        if (uploadError) throw uploadError;
        uploadedPaths.push(storagePath);
      }

      const { error: photoRowsError } = await supabase.from('album_photos').insert(
        uploadedPaths.map((storagePath, sortOrder) => ({ album_id: album.id, storage_path: storagePath, sort_order: sortOrder })),
      );
      if (photoRowsError) throw photoRowsError;

      const { error: publishError } = await supabase.from('albums').update({ status: 'published' }).eq('id', album.id);
      if (publishError) throw publishError;

      setAlbumTitle('');
      setAlbumDate('');
      setAlbumDescription('');
      setAlbumEventId('');
      setAlbumStatus('published');
      setPhotos([]);
      setNotice('Expediente publicado con sus fotografías.');
      const { data, error: refreshError } = await supabase.from('albums').select('id,title,description,status,created_at,occurred_on,event_id').order('created_at', { ascending: false });
      if (refreshError) throw refreshError;
      setAlbums((data ?? []) as AlbumRow[]);
    } catch (submitError) {
      if (uploadedPaths.length > 0) {
        await supabase.storage.from('mission-photos').remove(uploadedPaths);
      }
      if (albumId) {
        await supabase.from('albums').delete().eq('id', albumId);
      }
      setError(getErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditEvent = (event: EventRow) => {
    setEditingEventId(event.id);
    setEventTitle(event.title);
    setEventDate(toDateTimeLocal(event.starts_at));
    setEventLocation(event.location_name);
    setEventDescription(event.description);
    setEventCapacity(event.capacity?.toString() ?? '');
    setEventStatus(event.status);
    setEventUrl(event.event_url);
    setSelectedMapPath(event.map_path ?? '');
    setNotice('');
    setError('');
  };

  const handleCancelEventEdit = () => {
    setEditingEventId(null);
    setEventTitle(eventTitlePrefix);
    setEventDate('');
    setEventLocation('');
    setEventDescription('');
    setEventCapacity('');
    setEventStatus('published');
    setEventUrl('');
    setSelectedMapPath('');
  };

  const handleEditAlbum = (album: AlbumRow) => {
    setEditingAlbumId(album.id);
    setAlbumTitle(album.title);
    setAlbumDate(album.occurred_on ?? '');
    setAlbumDescription(album.description);
    setAlbumEventId(album.event_id ?? '');
    setAlbumStatus(album.status);
    setPhotos([]);
    setNotice('');
    setError('');
  };

  const handleCancelAlbumEdit = () => {
    setEditingAlbumId(null);
    setAlbumTitle('');
    setAlbumDate('');
    setAlbumDescription('');
    setAlbumEventId('');
    setAlbumStatus('published');
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-panel-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden border border-outline-variant bg-surface shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-outline-variant/80 px-5 py-5 sm:px-8">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-primary-container">
              <ShieldCheck className="h-4 w-4" />
              Administración / Legion-IX
            </div>
            <h2 id="admin-panel-title" className="font-tactical text-3xl font-bold uppercase text-primary sm:text-4xl">Panel de control</h2>
          </div>
          <button type="button" aria-label="Cerrar panel admin" onClick={onClose} disabled={submitting} className="flex h-10 w-10 shrink-0 items-center justify-center border border-outline-variant text-on-surface-variant transition-colors hover:border-primary-container hover:text-primary-container disabled:opacity-50">
            <X className="h-4 w-4" />
          </button>
        </header>

        {!isAdmin ? (
          <p role="alert" className="m-6 border border-red-400/50 p-4 font-mono text-xs font-bold uppercase tracking-widest text-red-200">Esta cuenta no tiene permisos de administrador.</p>
        ) : !supabase ? (
          <p role="alert" className="m-6 border border-outline-variant p-4 font-body text-sm text-on-surface-variant">Falta configurar Supabase en `.env.local`.</p>
        ) : (
          <>
            <div className="flex flex-wrap border-b border-outline-variant/70 px-5 sm:px-8">
              <button type="button" onClick={() => { setTab('events'); setNotice(''); setError(''); }} className={`border-b-2 px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-widest transition-colors ${tab === 'events' ? 'border-primary-container text-primary-container' : 'border-transparent text-on-surface-variant hover:text-primary'}`}>
                Eventos
              </button>
              <button type="button" onClick={() => { setTab('maps'); setNotice(''); setError(''); }} className={`border-b-2 px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-widest transition-colors ${tab === 'maps' ? 'border-primary-container text-primary-container' : 'border-transparent text-on-surface-variant hover:text-primary'}`}>
                Mapas
              </button>
              <button type="button" onClick={() => { setTab('albums'); setNotice(''); setError(''); }} className={`border-b-2 px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-widest transition-colors ${tab === 'albums' ? 'border-primary-container text-primary-container' : 'border-transparent text-on-surface-variant hover:text-primary'}`}>
                Álbumes
              </button>
              <button type="button" onClick={() => { setTab('members'); setNotice(''); setError(''); }} className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-widest transition-colors ${tab === 'members' ? 'border-primary-container text-primary-container' : 'border-transparent text-on-surface-variant hover:text-primary'}`}>
                <UsersRound className="h-3.5 w-3.5" />
                Miembros
              </button>
            </div>

            {tab === 'maps' ? (
              <div className="grid min-h-0 overflow-y-auto lg:grid-cols-[minmax(0,1.1fr)_minmax(18rem,0.9fr)]">
                <form onSubmit={handleSaveMap} className="flex flex-col gap-4 p-5 sm:p-8">
                  <h3 className="font-tactical text-2xl font-bold uppercase text-primary">Biblioteca de mapas</h3>
                  <p className="font-body text-sm text-on-surface-variant">Guarda los mapas aquí para reutilizarlos en varios eventos. Solo serán públicos cuando estén vinculados a un evento publicado.</p>
                  {mapLibraryError && <p role="alert" className="border border-amber-300/40 p-3 font-body text-sm text-amber-200">{mapLibraryError}</p>}
                  {error && <p role="alert" className="border border-red-400/50 bg-red-950/25 p-3 font-body text-sm text-red-200">{error}</p>}
                  {notice && <p role="status" className="border border-emerald-300/40 bg-emerald-950/20 p-3 font-body text-sm text-emerald-100">{notice}</p>}
                  <div>
                    <label htmlFor="admin-map-name" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Nombre del campo o mapa</label>
                    <input id="admin-map-name" required value={mapName} disabled={!mapLibraryAvailable || submitting} onChange={(event) => setMapName(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container disabled:opacity-50" />
                  </div>
                  <div>
                    <label htmlFor="admin-library-map" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Imagen del mapa</label>
                    <input key={mapInputKey} id="admin-library-map" type="file" accept="image/jpeg,image/png,image/webp" required disabled={!mapLibraryAvailable || submitting} onChange={(event) => setMapFile(event.target.files?.[0] ?? null)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-xs text-on-surface file:mr-3 file:border-0 file:bg-surface-container file:px-3 file:py-1 file:font-mono file:text-[9px] file:font-bold file:uppercase file:text-primary-container disabled:opacity-50" />
                    <p className="mt-1 font-body text-xs text-on-surface-variant">JPG, PNG o WebP; máximo 10 MB.</p>
                  </div>
                  <button type="submit" disabled={!mapLibraryAvailable || submitting || loading} className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 bg-primary-container px-4 font-mono text-xs font-bold uppercase tracking-widest text-on-primary disabled:opacity-50">
                    {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    Guardar mapa
                  </button>
                </form>
                <aside className="border-t border-outline-variant/80 bg-surface-container-low p-5 sm:p-8 lg:border-l lg:border-t-0">
                  <h3 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-on-surface-variant">Mapas guardados</h3>
                  {loading && <p role="status" className="mt-4 font-body text-sm text-on-surface-variant">Cargando mapas...</p>}
                  {!loading && mapLibraryAvailable && maps.length === 0 && <p className="mt-4 font-body text-sm text-on-surface-variant">Todavía no hay mapas guardados.</p>}
                  <div className="mt-4 flex flex-col divide-y divide-outline-variant/70">
                    {maps.map((map) => {
                      const linked = events.some((event) => event.map_path === map.storage_path);
                      return <div key={map.id} className="py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="block break-words font-tactical text-xl font-bold uppercase text-primary">{map.name}</span>
                            {linked && <span className="font-mono text-[9px] uppercase tracking-widest text-on-surface-variant">Vinculado a un evento</span>}
                          </div>
                          <button type="button" aria-label={`Borrar mapa ${map.name}`} title={linked ? 'Desvincula el mapa de sus eventos antes de borrarlo' : 'Borrar mapa'} disabled={submitting || linked} onClick={() => void handleDeleteMap(map)} className="flex h-9 w-9 shrink-0 items-center justify-center border border-red-400/40 text-red-200 hover:bg-red-950/50 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                        <MapPreview map={map} />
                      </div>;
                    })}
                  </div>
                </aside>
              </div>
            ) : tab === 'members' ? (
              <section className="min-h-0 overflow-y-auto p-5 sm:p-8">
                <div className="mb-6 max-w-3xl border-l-2 border-primary-container pl-4">
                  <h3 className="font-tactical text-2xl font-bold uppercase text-primary">Solicitudes de alta</h3>
                  <p className="mt-2 font-body text-sm leading-relaxed text-on-surface-variant">La aprobación como miembro y la validación del correo son independientes. Antes de validar un correo manualmente, comprueba por otro medio que pertenece a la persona. El rol admin se asigna por separado.</p>
                </div>
                {error && <p role="alert" className="mb-4 border border-red-400/50 bg-red-950/25 p-3 font-mono text-[10px] font-bold uppercase text-red-200">{error}</p>}
                {notice && <p role="status" className="mb-4 border border-emerald-300/40 bg-emerald-950/20 p-3 font-mono text-[10px] font-bold uppercase text-emerald-100">{notice}</p>}
                {membersLoading ? (
                  <div role="status" className="flex items-center gap-3 border border-outline-variant bg-surface-container-low p-5 font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    Consultando solicitudes...
                  </div>
                ) : memberRequests.length === 0 ? (
                  <p className="border border-dashed border-outline-variant p-5 font-body text-sm text-on-surface-variant">No hay solicitudes pendientes.</p>
                ) : (
                  <div className="flex flex-col divide-y divide-outline-variant/70 border-y border-outline-variant/70">
                    {memberRequests.map((request) => (
                      <article key={request.user_id} className="grid gap-4 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                        <div className="min-w-0">
                          <h4 className="break-words font-tactical text-2xl font-bold uppercase text-primary">{request.display_name || 'Nuevo miembro'}</h4>
                          <p className="mt-1 break-words font-body text-sm text-on-surface"><span className="text-on-surface-variant">Nombre y apellidos: </span>{memberName(request)}</p>
                          <p className="mt-1 break-all font-body text-sm text-on-surface-variant">{request.email}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">
                            <span>Alta: {new Date(request.created_at).toLocaleDateString('es-ES')}</span>
                            <span className={request.email_confirmed ? 'text-emerald-200' : 'text-amber-200'}>{request.email_confirmed ? 'Correo confirmado' : 'Correo pendiente'}</span>
                          </div>
                          <MemberDocument userId={request.user_id} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {!request.email_confirmed && (
                            <button type="button" disabled={submitting} onClick={() => void handleConfirmMemberEmail(request)} className="inline-flex min-h-10 items-center justify-center gap-2 border border-outline-variant px-3 font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface transition-colors hover:border-primary-container hover:text-primary-container disabled:opacity-50">
                              <Check className="h-3.5 w-3.5" />
                              Validar correo
                            </button>
                          )}
                          <button type="button" disabled={submitting} onClick={() => void handleApproveMember(request.user_id)} className="inline-flex min-h-10 items-center justify-center gap-2 border border-primary-container px-3 font-mono text-[9px] font-bold uppercase tracking-widest text-primary-container transition-colors hover:bg-primary-container hover:text-on-primary disabled:opacity-50">
                            <Check className="h-3.5 w-3.5" />
                            Aprobar miembro
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
                <div className="mt-10 border-t border-outline-variant/70 pt-6">
                  <h3 className="font-tactical text-2xl font-bold uppercase text-primary">Miembros aprobados</h3>
                  <p className="mt-2 font-body text-sm text-on-surface-variant">El rol admin se asigna aquí, después de aprobar la pertenencia.</p>
                  <div className="mt-4 flex flex-col divide-y divide-outline-variant/70 border-y border-outline-variant/70">
                    {approvedMembers.map((member) => (
                      <article key={member.user_id} className="grid gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                        <div className="min-w-0">
                          <h4 className="break-words font-tactical text-xl font-bold uppercase text-primary">{member.display_name || 'Miembro'}</h4>
                          <p className="mt-1 break-words font-body text-sm text-on-surface"><span className="text-on-surface-variant">Nombre y apellidos: </span>{memberName(member)}</p>
                          <p className="mt-1 break-all font-body text-sm text-on-surface-variant">{member.email}</p>
                          <span className={member.email_confirmed ? 'mt-2 inline-block font-mono text-[9px] font-bold uppercase tracking-widest text-emerald-200' : 'mt-2 inline-block font-mono text-[9px] font-bold uppercase tracking-widest text-amber-200'}>{member.email_confirmed ? 'Correo confirmado' : 'Correo pendiente'}</span>
                          <MemberDocument userId={member.user_id} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                        {!member.email_confirmed && (
                          <button type="button" disabled={submitting} onClick={() => void handleConfirmMemberEmail(member)} className="inline-flex min-h-10 items-center justify-center gap-2 border border-outline-variant px-3 font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface transition-colors hover:border-primary-container hover:text-primary-container disabled:opacity-50"><Check className="h-3.5 w-3.5" />Validar correo</button>
                        )}
                        {member.is_admin ? (
                          <span className="inline-flex items-center gap-2 border border-primary-container/60 px-3 py-2 font-mono text-[9px] font-bold uppercase tracking-widest text-primary-container"><ShieldCheck className="h-3.5 w-3.5" />Admin</span>
                        ) : (
                          <button type="button" disabled={submitting || !member.email_confirmed} title={!member.email_confirmed ? 'El correo debe estar confirmado' : undefined} onClick={() => void handlePromoteMember(member.user_id)} className="inline-flex min-h-10 items-center justify-center gap-2 bg-primary-container px-3 font-mono text-[9px] font-bold uppercase tracking-widest text-on-primary transition-colors hover:bg-primary disabled:cursor-not-allowed disabled:opacity-40"><ShieldCheck className="h-3.5 w-3.5" />Asignar rol admin</button>
                        )}
                        </div>
                      </article>
                    ))}
                    {!membersLoading && approvedMembers.length === 0 && <p className="py-4 font-body text-sm text-on-surface-variant">Todavía no hay miembros aprobados.</p>}
                  </div>
                </div>
              </section>
            ) : (
            <div className="grid min-h-0 overflow-y-auto lg:grid-cols-[minmax(0,1.1fr)_minmax(18rem,0.9fr)]">
              <div className="p-5 sm:p-8">
                {tab === 'events' ? (
                  <form className="flex flex-col gap-4" onSubmit={handleSaveEvent}>
                    <h3 className="font-tactical text-2xl font-bold uppercase text-primary">{editingEventId ? 'Editar operación' : 'Nueva operación'}</h3>
                    <div>
                      <label htmlFor="admin-event-title" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Nombre</label>
                      <input id="admin-event-title" required value={eventTitle} onChange={(event) => setEventTitle(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="admin-event-date" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Fecha y hora</label>
                        <input id="admin-event-date" type="datetime-local" value={eventDate} onChange={(event) => setEventDate(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                      </div>
                      <div>
                        <label htmlFor="admin-event-capacity" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Plazas (opcional)</label>
                        <input id="admin-event-capacity" type="number" min="1" value={eventCapacity} onChange={(event) => setEventCapacity(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="admin-event-location" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Ubicación</label>
                      <input id="admin-event-location" required value={eventLocation} onChange={(event) => setEventLocation(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                    </div>
                    <div>
                      <label htmlFor="admin-event-description" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Briefing</label>
                      <textarea id="admin-event-description" rows={3} value={eventDescription} onChange={(event) => setEventDescription(event.target.value)} className="w-full resize-y border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                      <p className="mt-1 font-body text-xs text-on-surface-variant">El briefing será visible públicamente al publicar el evento.</p>
                    </div>
                    {!loading && !eventDetailsAvailable && <p role="alert" className="border border-amber-300/40 p-3 font-body text-sm text-amber-200">El enlace y el mapa no están disponibles. Comprueba la conexión y la migración de expedientes de eventos en Supabase.</p>}
                    <div>
                      <label htmlFor="admin-event-url" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">URL del evento (opcional)</label>
                      <input id="admin-event-url" type="url" disabled={!eventDetailsAvailable || submitting} value={eventUrl} onChange={(event) => setEventUrl(event.target.value)} placeholder="https://" className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container disabled:opacity-50" />
                    </div>
                    <div>
                      <label htmlFor="admin-event-map" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Mapa del campo (opcional)</label>
                      <select id="admin-event-map" value={selectedMapPath} disabled={!eventDetailsAvailable || !mapLibraryAvailable || submitting} onChange={(event) => setSelectedMapPath(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container disabled:opacity-50">
                        <option value="">Sin mapa</option>
                        {!mapLibraryAvailable && selectedMapPath && <option value={selectedMapPath}>Mapa actual conservado</option>}
                        {maps.map((map) => <option key={map.id} value={map.storage_path}>{map.name}</option>)}
                      </select>
                      <p className="mt-1 font-body text-xs text-on-surface-variant">El mapa será público al publicar el evento y permanecerá en la biblioteca si lo desvinculas.</p>
                      {!loading && mapLibraryError && <p role="alert" className="mt-2 font-body text-xs text-amber-200">{mapLibraryError}</p>}
                      <button type="button" disabled={submitting} onClick={() => { setTab('maps'); setNotice(''); setError(''); }} className="mt-2 font-mono text-[9px] font-bold uppercase tracking-widest text-primary-container underline underline-offset-4">Gestionar biblioteca de mapas</button>
                    </div>
                    <div>
                      <label htmlFor="admin-event-status" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Publicación</label>
                      <select id="admin-event-status" value={eventStatus} onChange={(event) => setEventStatus(event.target.value as EventStatus)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container">
                        <option value="draft">Borrador</option>
                        <option value="published">Publicar ahora</option>
                        {editingEventId && <option value="cancelled">Cancelada</option>}
                      </select>
                    </div>
                    <button type="submit" disabled={submitting || loading} className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 bg-primary-container px-4 font-mono text-xs font-bold uppercase tracking-widest text-on-primary disabled:opacity-50">
                      {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}
                      {editingEventId ? 'Guardar cambios' : 'Guardar operación'}
                    </button>
                    {editingEventId && <button type="button" disabled={submitting} onClick={handleCancelEventEdit} className="min-h-10 border border-outline-variant px-4 font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant hover:border-primary-container hover:text-primary-container disabled:opacity-50">Cancelar edición</button>}
                  </form>
                ) : (
                  <form className="flex flex-col gap-4" onSubmit={handleSaveAlbum}>
                    <h3 className="font-tactical text-2xl font-bold uppercase text-primary">{editingAlbumId ? 'Editar expediente' : 'Nuevo expediente'}</h3>
                    <div>
                      <label htmlFor="admin-album-title" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Operación</label>
                      <input id="admin-album-title" required value={albumTitle} onChange={(event) => setAlbumTitle(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="admin-album-date" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Fecha</label>
                        <input id="admin-album-date" type="date" value={albumDate} onChange={(event) => setAlbumDate(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                      </div>
                      <div>
                        <label htmlFor="admin-album-event" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Evento relacionado</label>
                        <select id="admin-album-event" value={albumEventId} onChange={(event) => setAlbumEventId(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container">
                          <option value="">Sin vincular</option>
                          {events.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="admin-album-description" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Nota de archivo</label>
                      <textarea id="admin-album-description" rows={2} value={albumDescription} onChange={(event) => setAlbumDescription(event.target.value)} className="w-full resize-y border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                    </div>
                    {editingAlbumId ? (
                      <div>
                        <label htmlFor="admin-album-status" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Estado</label>
                        <select id="admin-album-status" value={albumStatus} onChange={(event) => setAlbumStatus(event.target.value as AlbumRow['status'])} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container">
                          <option value="draft">Borrador</option>
                          <option value="published">Publicado</option>
                          <option value="archived">Archivado</option>
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="admin-album-photos" className="mb-1.5 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">Fotografías</label>
                        <input id="admin-album-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple required onChange={(event) => setPhotos(Array.from(event.target.files ?? []))} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-xs text-on-surface file:mr-3 file:border-0 file:bg-surface-container file:px-3 file:py-1 file:font-mono file:text-[9px] file:font-bold file:uppercase file:text-primary-container" />
                        {photos.length > 0 && <p className="mt-2 font-mono text-[9px] uppercase tracking-widest text-on-surface-variant">{photos.length} archivos seleccionados</p>}
                      </div>
                    )}
                    <button type="submit" disabled={submitting || (!editingAlbumId && photos.length === 0)} className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 bg-primary-container px-4 font-mono text-xs font-bold uppercase tracking-widest text-on-primary disabled:opacity-50">
                      {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                      {editingAlbumId ? 'Guardar cambios' : 'Subir y publicar expediente'}
                    </button>
                    {editingAlbumId && <button type="button" disabled={submitting} onClick={handleCancelAlbumEdit} className="min-h-10 border border-outline-variant px-4 font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant hover:border-primary-container hover:text-primary-container disabled:opacity-50">Cancelar edición</button>}
                  </form>
                )}
              </div>

              <aside className="border-t border-outline-variant/80 bg-surface-container-low p-5 sm:p-8 lg:border-l lg:border-t-0">
                <div className="mb-5 flex items-center justify-between gap-3">
                  <h3 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-on-surface-variant">{tab === 'events' ? 'Eventos registrados' : 'Expedientes registrados'}</h3>
                  {loading && <LoaderCircle className="h-4 w-4 animate-spin text-primary-container" />}
                </div>
                {error && <p role="alert" className="mb-4 border border-red-400/50 bg-red-950/25 p-3 font-mono text-[10px] font-bold uppercase text-red-200">{error}</p>}
                {notice && <p role="status" className="mb-4 border border-emerald-300/40 bg-emerald-950/20 p-3 font-mono text-[10px] font-bold uppercase text-emerald-100">{notice}</p>}
                <div className="flex flex-col divide-y divide-outline-variant/70">
                  {tab === 'events' ? events.map((event) => (
                    <div key={event.id} className="py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="block break-words font-tactical text-xl font-bold uppercase text-primary">{event.title}</span>
                          <span className="mt-1 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">{event.location_name || 'Ubicación pendiente'}</span>
                          <span className="mt-1 block font-mono text-[9px] uppercase tracking-widest text-on-surface-variant">{event.starts_at ? new Date(event.starts_at).toLocaleString('es-ES') : 'Fecha pendiente'}</span>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                          <span className={`border px-2 py-1 font-mono text-[8px] font-bold uppercase tracking-widest ${event.status === 'published' ? (isEventCompleted(event.starts_at, new Date()) ? 'border-outline-variant text-on-surface-variant' : 'border-emerald-300/40 text-emerald-200') : event.status === 'cancelled' ? 'border-red-300/40 text-red-200' : 'border-outline-variant text-on-surface-variant'}`}>
                            {event.status === 'published' ? (isEventCompleted(event.starts_at, new Date()) ? 'Completado' : 'Activo') : event.status === 'cancelled' ? 'Cancelado' : 'Borrador'}
                          </span>
                          <button type="button" aria-label={`Editar ${event.title}`} title="Editar operación" disabled={submitting} onClick={() => handleEditEvent(event)} className="flex h-9 w-9 items-center justify-center border border-outline-variant text-on-surface-variant transition-colors hover:border-primary-container hover:text-primary-container disabled:opacity-50">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" aria-label={`Borrar ${event.title}`} title={event.map_path && !mapLibraryAvailable ? 'La biblioteca debe estar disponible para conservar el mapa' : 'Borrar operación'} disabled={submitting || Boolean(event.map_path && !mapLibraryAvailable)} onClick={() => void handleDeleteEvent(event)} className="flex h-9 w-9 items-center justify-center border border-red-400/40 text-red-200 transition-colors hover:bg-red-950/50 disabled:opacity-50">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <EventAttendees event={event} />
                    </div>
                  )) : albums.map((album) => (
                    <div key={album.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <span className="block break-words font-tactical text-xl font-bold uppercase text-primary">{album.title}</span>
                        <span className="mt-1 block font-mono text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">{album.occurred_on ? new Date(`${album.occurred_on}T00:00:00`).toLocaleDateString('es-ES') : 'Fecha pendiente'}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className={`border px-2 py-1 font-mono text-[8px] font-bold uppercase tracking-widest ${album.status === 'published' ? 'border-emerald-300/40 text-emerald-200' : 'border-outline-variant text-on-surface-variant'}`}>
                          {album.status === 'published' ? 'Publicado' : album.status === 'archived' ? 'Archivado' : 'Borrador'}
                        </span>
                        <button type="button" aria-label={`Editar ${album.title}`} title="Editar expediente" disabled={submitting} onClick={() => handleEditAlbum(album)} className="flex h-9 w-9 items-center justify-center border border-outline-variant text-on-surface-variant transition-colors hover:border-primary-container hover:text-primary-container disabled:opacity-50">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {!loading && (tab === 'events' ? events.length === 0 : albums.length === 0) && (
                    <p className="py-5 font-body text-sm text-on-surface-variant">Todavía no hay registros.</p>
                  )}
                </div>
              </aside>
            </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}