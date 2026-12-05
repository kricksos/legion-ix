import { useEffect, useState, type FormEvent } from 'react';
import { LogIn, LogOut, Mail, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { gameRoleOptions, parseGameRoles, type GameRole } from '../lib/gameRoles';

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
}

function GameRoleFields({ value, onChange, disabled = false }: {
  value: GameRole[];
  onChange: (roles: GameRole[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-60">
      <legend className="mb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Roles de juego</legend>
      <p className="mb-2 font-body text-xs text-on-surface-variant">Puedes seleccionar varios roles.</p>
      <div className="grid gap-2 min-[480px]:grid-cols-2">
        {gameRoleOptions.map(option => (
          <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-2 border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface">
            <input type="checkbox" name="gameRoles" value={option.value} checked={value.includes(option.value)}
              onChange={event => onChange(event.target.checked ? [...value, option.value] : value.filter(role => role !== option.value))}
              className="h-4 w-4 shrink-0 accent-primary-container" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function getAuthErrorMessage(error: unknown, passwordReset = false) {
  const message = error instanceof Error ? error.message : '';
  const normalizedMessage = message.toLowerCase();

  if (normalizedMessage.includes('rate limit') || normalizedMessage.includes('over_email_send_rate_limit')) {
    if (passwordReset) return 'Supabase ha limitado temporalmente el envío de correos. Espera antes de volver a intentarlo.';
    return 'Supabase ha limitado temporalmente el envío de correos. Espera antes de volver a intentarlo; si la cuenta ya se creó, no repitas el registro. Para altas frecuentes, configura un SMTP propio en Supabase.';
  }
  if (normalizedMessage.includes('already registered') || normalizedMessage.includes('user already exists')) {
    return 'Ya existe una cuenta con ese correo. Inicia sesión o revisa el correo de confirmación que se envió anteriormente.';
  }
  return message || 'No se pudo completar la solicitud.';
}

export default function AuthDialog({ open, onClose }: AuthDialogProps) {
  const { user, isAdmin, memberStatus, loading, configured, authLinkError, passwordRecovery, signIn, signUp, signOut, requestPasswordReset, completePasswordReset, updateDisplayName } = useAuth();
  const [mode, setMode] = useState<'sign-in' | 'sign-up' | 'forgot-password'>('sign-in');
  const [displayName, setDisplayName] = useState('');
  const [nickname, setNickname] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gameRoles, setGameRoles] = useState<GameRole[]>([]);
  const [gameRolesAvailable, setGameRolesAvailable] = useState(false);
  const [nicknameLoading, setNicknameLoading] = useState(false);
  const [nicknameSaving, setNicknameSaving] = useState(false);
  const [identityAvailable, setIdentityAvailable] = useState(false);
  const [hasDocument, setHasDocument] = useState<boolean | null>(null);
  const [identityDocument, setIdentityDocument] = useState('');
  const [documentSaving, setDocumentSaving] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(authLinkError);

  useEffect(() => {
    if (!user) {
      setNickname('');
      setFirstName('');
      setLastName('');
      setGameRoles([]);
      setGameRolesAvailable(false);
      setHasDocument(null);
      setIdentityDocument('');
      setIdentityAvailable(false);
      setGameRolesAvailable(false);
      setGameRoles([]);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !user || !supabase || passwordRecovery) return;

    let active = true;
    setNicknameLoading(true);
    setIdentityAvailable(false);
    setHasDocument(null);
    setIdentityDocument('');
    void (async () => {
      try {
        const [profile, identity, documentStatus, roles] = await Promise.all([
          supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
          supabase.from('profiles').select('first_name,last_name').eq('id', user.id).maybeSingle(),
          supabase.rpc('has_my_identity_document'),
          supabase.from('profiles').select('game_roles').eq('id', user.id).maybeSingle(),
        ]);
        if (!active) return;
        if (profile.error) {
          setError('No se pudo cargar tu nick. Inténtalo de nuevo.');
        } else {
          setNickname(profile.data?.display_name ?? String(user.user_metadata.display_name ?? ''));
        }
        if (identity.error || documentStatus.error || !identity.data) {
          setError('Los datos de identidad no están disponibles. Es necesario configurar la base de datos.');
        } else {
          setFirstName(identity.data.first_name);
          setLastName(identity.data.last_name);
          setIdentityAvailable(true);
          setHasDocument(documentStatus.data === true);
        }
        if (roles.error || !roles.data) {
          setError('No se pudieron cargar los roles de juego. Comprueba que la migración de roles está aplicada en Supabase.');
        } else {
          setGameRoles(parseGameRoles(roles.data.game_roles));
          setGameRolesAvailable(true);
        }
      } catch {
        if (active) setError('No se pudieron cargar los datos de tu cuenta. Inténtalo de nuevo.');
      } finally {
        if (active) setNicknameLoading(false);
      }
    })();

    return () => {
      active = false;
      setIdentityDocument('');
    };
  }, [open, user?.id, passwordRecovery]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setNotice('');
    setError('');

    try {
      if (mode === 'sign-in') {
        await signIn(email, password);
        onClose();
      } else if (mode === 'sign-up') {
        const cleanDisplayName = displayName.trim().replace(/\s+/g, ' ');
        const cleanFirstName = firstName.trim().replace(/\s+/g, ' ');
        const cleanLastName = lastName.trim().replace(/\s+/g, ' ');
        if (cleanDisplayName.length < 2 || !cleanFirstName || !cleanLastName) {
          throw new Error('Escribe tu nick, nombre y apellidos.');
        }
        const confirmationRequired = await signUp(cleanDisplayName, cleanFirstName, cleanLastName, email, password, gameRoles);
        setNotice(confirmationRequired ? 'Cuenta creada. Confirma el correo y, después, espera la aprobación de la administración.' : 'Cuenta creada. Ahora queda pendiente la aprobación de la administración.');
      } else {
        await requestPasswordReset(email.trim());
        setNotice('Si existe una cuenta con ese correo, recibirás un enlace para restablecer tu contraseña.');
      }
    } catch (submitError) {
      setError(getAuthErrorMessage(submitError, mode === 'forgot-password'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('');
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      await completePasswordReset(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Contraseña actualizada correctamente.');
    } catch (resetError) {
      setError(getAuthErrorMessage(resetError, true));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setError('');
    try {
      await signOut();
      onClose();
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'No se pudo cerrar la sesión.');
    }
  };

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !user) return;

    const cleanNickname = nickname.trim().replace(/\s+/g, ' ');
    if (!cleanNickname) {
      setError('Escribe un nick antes de guardar.');
      return;
    }

    setNicknameSaving(true);
    setNotice('');
    setError('');
    try {
      const cleanFirstName = firstName.trim().replace(/\s+/g, ' ');
      const cleanLastName = lastName.trim().replace(/\s+/g, ' ');
      const values = identityAvailable
        ? { display_name: cleanNickname, first_name: cleanFirstName, last_name: cleanLastName }
        : { display_name: cleanNickname };
      const profileValues = gameRolesAvailable ? { ...values, game_roles: parseGameRoles(gameRoles) } : values;
      const updateQuery = supabase
        .from('profiles')
        .update(profileValues)
        .eq('id', user.id);
      const { data: updatedProfile, error: updateError } = gameRolesAvailable
        ? await updateQuery.select('display_name,game_roles').maybeSingle()
        : await updateQuery.select('display_name').maybeSingle();
      if (updateError) throw updateError;
      if (!updatedProfile) throw new Error('No se pudo encontrar tu perfil para guardar los cambios.');
      if (gameRolesAvailable) {
        if (!('game_roles' in updatedProfile)) throw new Error('No se pudieron comprobar los roles guardados.');
        setGameRoles(parseGameRoles(updatedProfile.game_roles));
      }
      setNickname(cleanNickname);
      setFirstName(cleanFirstName);
      setLastName(cleanLastName);
      updateDisplayName(cleanNickname);
      const profileNotice = identityAvailable ? 'Datos de la cuenta actualizados.' : 'Nick actualizado. Los datos de identidad aún no están disponibles.';
      setNotice(gameRolesAvailable ? profileNotice : `${profileNotice} Los roles de juego no se han actualizado porque no están disponibles.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudieron guardar los datos de la cuenta.');
    } finally {
      setNicknameSaving(false);
    }
  };

  const saveDocument = async (value: string | null) => {
    if (!supabase || !user || !identityAvailable) return;
    const cleanDocument = value?.trim() ?? null;
    if (value !== null && !cleanDocument) {
      setError('Escribe un DNI antes de guardarlo.');
      return;
    }

    setDocumentSaving(true);
    setNotice('');
    setError('');
    try {
      const { error: documentError } = await supabase.rpc('set_my_identity_document', { p_document: cleanDocument });
      if (documentError) throw documentError;
      setIdentityDocument('');
      setHasDocument(cleanDocument !== null);
      setNotice(cleanDocument === null ? 'DNI eliminado.' : 'DNI guardado. Solo la administración puede consultarlo.');
    } catch {
      setError('No se pudo guardar el cambio del DNI. Inténtalo de nuevo.');
    } finally {
      setDocumentSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden border border-outline-variant bg-surface shadow-2xl">
        <div aria-hidden="true" className="pointer-events-none absolute inset-2 border border-primary-container/15" />
        <header className="relative shrink-0 px-6 pb-2 pt-6 sm:px-8 sm:pt-8">
          <button type="button" aria-label="Cerrar acceso" onClick={onClose} className="absolute right-6 top-6 flex h-10 w-10 items-center justify-center border border-outline-variant text-on-surface-variant transition-colors hover:border-primary-container hover:text-primary-container sm:right-8 sm:top-8">
            <X className="h-4 w-4" />
          </button>
          <div className="mb-3 inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-primary-container">
            <ShieldCheck className="h-4 w-4" />
            Acceso de unidad
          </div>
          <h2 id="auth-title" className="max-w-[calc(100%-3rem)] font-tactical text-3xl font-bold uppercase leading-none text-primary sm:text-4xl">
            {passwordRecovery ? 'Nueva contraseña' : user ? 'Sesión activa' : mode === 'sign-in' ? 'Identificación' : mode === 'sign-up' ? 'Alta de usuario' : 'Recuperar contraseña'}
          </h2>
        </header>

        <div className="relative min-h-0 overflow-y-auto px-6 pb-6 [scrollbar-color:#8c7d4d_#121414] [scrollbar-width:thin] sm:px-8 sm:pb-8">
          {!configured ? (
            <p role="status" className="mt-6 border border-outline-variant bg-surface-container-low p-4 font-body text-sm leading-relaxed text-on-surface-variant">
              Supabase aún no está configurado. Añade `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` a `.env.local` y reinicia Vite.
            </p>
          ) : passwordRecovery ? (
            <form className="mt-6 flex flex-col gap-4" onSubmit={handleResetPassword}>
              <p className="font-body text-sm leading-relaxed text-on-surface-variant">Introduce tu nueva contraseña para recuperar el acceso.</p>
              <div>
                <label htmlFor="auth-new-password" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Nueva contraseña</label>
                <input id="auth-new-password" type="password" autoComplete="new-password" minLength={6} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
              </div>
              <div>
                <label htmlFor="auth-confirm-password" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Confirmar contraseña</label>
                <input id="auth-confirm-password" type="password" autoComplete="new-password" minLength={6} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
              </div>
              <button type="submit" disabled={submitting} className="min-h-11 bg-primary-container px-4 font-mono text-xs font-bold uppercase tracking-widest text-on-primary disabled:cursor-wait disabled:opacity-60">
                {submitting ? 'Guardando...' : 'Guardar contraseña'}
              </button>
              {error && <p role="alert" className="border border-red-400/50 bg-red-950/25 p-3 font-mono text-[10px] font-bold uppercase leading-relaxed text-red-200">{error}</p>}
            </form>
          ) : loading ? (
            <p role="status" className="mt-6 font-mono text-xs font-bold uppercase tracking-widest text-on-surface-variant">Comprobando credenciales...</p>
          ) : user ? (
            <div className="mt-6 flex flex-col gap-5">
              <div className="border-l-2 border-primary-container pl-4">
                <span className="block break-all font-body text-sm text-primary">{user.email}</span>
                <span className="mt-2 inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">
                  <span className={`h-2 w-2 rounded-full ${isAdmin ? 'bg-primary-container' : 'bg-emerald-300'}`} />
                  {isAdmin ? 'Administrador' : memberStatus === 'approved' ? 'Miembro' : memberStatus === 'pending' ? 'Pendiente de aprobación' : memberStatus === 'rejected' ? 'Solicitud rechazada' : 'Estado sin confirmar'}
                </span>
              </div>
              {memberStatus === 'pending' && (
                <p role="status" className="border border-amber-300/40 bg-amber-950/20 p-3 font-mono text-[10px] font-bold uppercase leading-relaxed text-amber-100">
                  Tu alta está pendiente de aprobación. Cuando se apruebe, podrás apuntarte a operaciones.
                </p>
              )}
              {memberStatus === 'rejected' && (
                <p role="status" className="border border-red-300/40 bg-red-950/20 p-3 font-mono text-[10px] font-bold uppercase leading-relaxed text-red-100">
                  Tu solicitud de alta no ha sido aprobada. Contacta con la administración.
                </p>
              )}
              <form onSubmit={handleSaveProfile} className="flex flex-col gap-3 border-t border-outline-variant/70 pt-5">
                <div>
                  <label htmlFor="account-nickname" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Nick visible</label>
                  <input id="account-nickname" name="nickname" type="text" autoComplete="nickname" maxLength={32} minLength={2} required disabled={nicknameLoading} value={nickname} onChange={(event) => setNickname(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container disabled:opacity-60" placeholder={nicknameLoading ? 'Cargando nick...' : 'Escribe tu nick'} />
                </div>
                <div className="grid gap-3 min-[480px]:grid-cols-2">
                  <div className="min-w-0">
                    <label htmlFor="account-first-name" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Nombre</label>
                    <input id="account-first-name" name="firstName" type="text" autoComplete="given-name" maxLength={80} disabled={!identityAvailable || nicknameLoading} value={firstName} onChange={(event) => setFirstName(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container disabled:opacity-60" />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="account-last-name" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Apellidos</label>
                    <input id="account-last-name" name="lastName" type="text" autoComplete="family-name" maxLength={80} disabled={!identityAvailable || nicknameLoading} value={lastName} onChange={(event) => setLastName(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container disabled:opacity-60" />
                  </div>
                </div>
                <GameRoleFields value={gameRoles} onChange={setGameRoles} disabled={nicknameLoading || nicknameSaving || !gameRolesAvailable} />
                <button type="submit" disabled={nicknameLoading || nicknameSaving || nickname.trim().length < 2} className="inline-flex min-h-11 items-center justify-center gap-2 bg-primary-container px-4 font-mono text-xs font-bold uppercase tracking-widest text-on-primary transition-colors hover:bg-primary disabled:cursor-not-allowed disabled:opacity-50">
                  {nicknameSaving ? 'Guardando...' : 'Guardar datos'}
                </button>
              </form>
              <form onSubmit={(event) => { event.preventDefault(); void saveDocument(identityDocument); }} className="flex flex-col gap-3 border-t border-outline-variant/70 pt-5">
                <div>
                  <label htmlFor="account-document" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">DNI opcional</label>
                  <p className="mb-2 font-body text-sm text-on-surface-variant">{hasDocument === null ? 'Estado del DNI no disponible.' : hasDocument ? 'Ya hay un DNI guardado. Puedes sustituirlo o eliminarlo.' : 'Solo la administración podrá consultar este dato.'}</p>
                  <input id="account-document" name="identityDocument" type="password" autoComplete="off" maxLength={32} disabled={!identityAvailable || documentSaving} value={identityDocument} onChange={(event) => setIdentityDocument(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container disabled:opacity-60" placeholder={hasDocument ? 'Escribe un DNI para sustituirlo' : 'Escribe tu DNI'} />
                </div>
                <button type="submit" disabled={!identityAvailable || documentSaving || !identityDocument.trim()} className="min-h-11 border border-primary-container px-4 font-mono text-xs font-bold uppercase tracking-widest text-primary-container disabled:cursor-not-allowed disabled:opacity-50">
                  {documentSaving ? 'Guardando...' : hasDocument ? 'Sustituir DNI' : 'Guardar DNI'}
                </button>
                {hasDocument && <button type="button" disabled={documentSaving} onClick={() => void saveDocument(null)} className="min-h-10 border border-outline-variant px-4 font-mono text-xs font-bold uppercase tracking-widest text-on-surface-variant disabled:opacity-50">Eliminar DNI</button>}
              </form>
              {notice && <p role="status" className="border border-emerald-300/40 bg-emerald-950/20 p-3 font-mono text-[10px] font-bold uppercase leading-relaxed text-emerald-100">{notice}</p>}
              {error && <p role="alert" className="border border-red-400/50 bg-red-950/25 p-3 font-mono text-[10px] font-bold uppercase leading-relaxed text-red-200">{error}</p>}
              <button type="button" onClick={handleSignOut} className="inline-flex min-h-11 items-center justify-center gap-2 border border-outline-variant px-4 font-mono text-xs font-bold uppercase tracking-widest text-on-surface-variant transition-colors hover:border-primary-container hover:text-primary-container">
                <LogOut className="h-4 w-4" />
                Cerrar sesión
              </button>
            </div>
          ) : (
            <>
              {mode !== 'forgot-password' && <div role="tablist" aria-label="Tipo de acceso" className="mt-6 grid grid-cols-2 border border-outline-variant">
                <button type="button" role="tab" aria-selected={mode === 'sign-in'} onClick={() => { setMode('sign-in'); setNotice(''); setError(''); }} className={`min-h-10 font-mono text-[10px] font-bold uppercase tracking-widest transition-colors ${mode === 'sign-in' ? 'bg-primary-container text-on-primary' : 'text-on-surface-variant hover:text-primary'}`}>
                  Iniciar sesión
                </button>
                <button type="button" role="tab" aria-selected={mode === 'sign-up'} onClick={() => { setMode('sign-up'); setNotice(''); setError(''); }} className={`min-h-10 border-l border-outline-variant font-mono text-[10px] font-bold uppercase tracking-widest transition-colors ${mode === 'sign-up' ? 'bg-primary-container text-on-primary' : 'text-on-surface-variant hover:text-primary'}`}>
                  Crear cuenta
                </button>
              </div>}

              <form className="mt-5 flex flex-col gap-4" onSubmit={handleSubmit}>
                {mode === 'forgot-password' && <p className="font-body text-sm leading-relaxed text-on-surface-variant">Escribe tu correo y te enviaremos un enlace para crear una nueva contraseña.</p>}
                {mode === 'sign-up' && (
                  <>
                    <div>
                      <label htmlFor="auth-display-name" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Nick visible</label>
                      <input id="auth-display-name" name="displayName" autoComplete="nickname" minLength={2} maxLength={32} required value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                    </div>
                    <div className="grid gap-4 min-[480px]:grid-cols-2">
                      <div className="min-w-0">
                        <label htmlFor="auth-first-name" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Nombre</label>
                        <input id="auth-first-name" name="firstName" autoComplete="given-name" maxLength={80} required value={firstName} onChange={(event) => setFirstName(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                      </div>
                      <div className="min-w-0">
                        <label htmlFor="auth-last-name" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Apellidos</label>
                        <input id="auth-last-name" name="lastName" autoComplete="family-name" maxLength={80} required value={lastName} onChange={(event) => setLastName(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                      </div>
                    </div>
                    <GameRoleFields value={gameRoles} onChange={setGameRoles} disabled={submitting} />
                  </>
                )}
                <div>
                  <label htmlFor="auth-email" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Email</label>
                  <input id="auth-email" name="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                </div>
                {mode !== 'forgot-password' && <div>
                  <label htmlFor="auth-password" className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Contraseña</label>
                  <input id="auth-password" name="password" type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} className="min-h-11 w-full border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface outline-none focus:border-primary-container" />
                </div>}
                {mode === 'sign-in' && <button type="button" disabled={submitting} onClick={() => { setMode('forgot-password'); setNotice(''); setError(''); }} className="self-start font-mono text-[10px] font-bold uppercase tracking-widest text-primary-container underline underline-offset-4 disabled:opacity-50">¿Has olvidado tu contraseña?</button>}
                <button type="submit" disabled={submitting} className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 bg-primary-container px-4 font-mono text-xs font-bold uppercase tracking-widest text-on-primary transition-colors hover:bg-primary disabled:cursor-wait disabled:opacity-60">
                  {mode === 'sign-in' ? <LogIn className="h-4 w-4" /> : mode === 'sign-up' ? <UserPlus className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
                  {submitting ? 'Procesando...' : mode === 'sign-in' ? 'Acceder' : mode === 'sign-up' ? 'Crear cuenta' : 'Enviar enlace'}
                </button>
                {mode === 'forgot-password' && <button type="button" disabled={submitting} onClick={() => { setMode('sign-in'); setNotice(''); setError(''); }} className="min-h-10 border border-outline-variant px-4 font-mono text-[10px] font-bold uppercase tracking-widest text-on-surface-variant disabled:opacity-50">Volver a iniciar sesión</button>}
                {notice && <p role="status" className="border border-emerald-300/40 bg-emerald-950/20 p-3 font-mono text-[10px] font-bold uppercase leading-relaxed text-emerald-100">{notice}</p>}
                {error && <p role="alert" className="border border-red-400/50 bg-red-950/25 p-3 font-mono text-[10px] font-bold uppercase leading-relaxed text-red-200">{error}</p>}
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}