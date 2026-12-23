/**
 * Auth - Componente de autenticación de usuarios
 *
 * Maneja el inicio de sesión, el registro y la recuperación de contraseña
 * mediante Supabase.
 *
 * Funcionalidades:
 * - Inicio de sesión con email/contraseña
 * - Registro de nuevos usuarios
 * - Envío del correo de recuperación
 * - Elección de una contraseña nueva tras el enlace del correo
 *
 * @component
 * @param {Object} props
 * @param {boolean} [props.recovery=false] - Si el usuario llegó desde el enlace de recuperación
 * @param {Function} [props.onRecoveryComplete] - Se llama al guardar la nueva contraseña
 * @returns {JSX.Element} Formulario de autenticación
 */
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase.js';

const MODE_COPY = {
  login: { subtitle: 'Inicia tu Aventura', submit: 'ENTRAR AL JUEGO' },
  signup: { subtitle: 'Crea un Nuevo Héroe', submit: 'REGISTRAR HÉROE' },
  recover: { subtitle: 'Recupera tu Acceso', submit: 'ENVIAR ENLACE' },
  update: { subtitle: 'Elige una Nueva Contraseña', submit: 'GUARDAR CONTRASEÑA' },
};

export default function Auth({ recovery = false, onRecoveryComplete }) {
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState(recovery ? 'update' : 'login');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (recovery) {
      setMode('update');
      setError(null);
      setNotice(null);
      setPassword('');
    }
  }, [recovery]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError(null);
    setNotice(null);
    setPassword('');
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
      } else if (mode === 'signup') {
        const { error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              username: email.split('@')[0],
            },
          },
        });
        if (signUpError) throw signUpError;
        setMode('login');
        setPassword('');
        setNotice('Registro hecho. Revisa tu correo o inicia sesión si la verificación no es obligatoria.');
      } else if (mode === 'recover') {
        const redirectTo = `${window.location.origin}/`;
        const { error: recoverError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
        if (recoverError) throw recoverError;
        // No revelar si el correo existe: el mensaje es el mismo en ambos casos.
        setNotice('Si hay una cuenta con ese correo, recibirás un enlace para elegir una contraseña nueva.');
      } else if (mode === 'update') {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        onRecoveryComplete?.();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const copy = MODE_COPY[mode] ?? MODE_COPY.login;
  const showEmail = mode !== 'update';
  const showPassword = mode === 'login' || mode === 'signup' || mode === 'update';

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-quest-bg relative overflow-hidden">
      <div className="absolute inset-0 opacity-20 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-quest-purple rounded-full backdrop-blur-sm" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-quest-blue rounded-full backdrop-blur-sm" />
        <div className="absolute inset-0" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, #2a2a6e 1px, transparent 0)', backgroundSize: '24px 24px' }} />
      </div>

      <div className="w-full max-w-[400px] relative anim-fade-in">
        <div className="text-center mb-8">
          <h1 id="auth-title" className="text-2xl sm:text-3xl font-pixel text-quest-gold drop-shadow-[0_4px_0_rgba(0,0,0,0.5)] tracking-tighter mb-2">
            HABIT QUEST
          </h1>
          <p className="text-quest-textDim text-[10px] tracking-widest uppercase">
            {copy.subtitle}
          </p>
        </div>

        <div className="card-pixel p-6 sm:p-8">
          <form onSubmit={handleAuth} className="space-y-6" aria-labelledby="auth-title" method="post">
            {showEmail && (
              <div>
                <label htmlFor="auth-email" className="block text-quest-textDim text-[10px] sm:text-[8px] uppercase mb-2 tracking-wider">Correo Electrónico</label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck="false"
                  required
                  className="input-pixel"
                  placeholder="aventurero@ejemplo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid="false"
                />
              </div>
            )}

            {showPassword && (
              <div>
                <label htmlFor="auth-password" className="block text-quest-textDim text-[10px] sm:text-[8px] uppercase mb-2 tracking-wider">
                  {mode === 'update' ? 'Nueva Contraseña' : 'Contraseña'}
                </label>
                <input
                  id="auth-password"
                  name="password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  className="input-pixel"
                  placeholder="********"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid="false"
                />
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('recover')}
                    className="mt-3 min-h-[48px] sm:min-h-0 text-quest-cyan text-[8px] hover:text-white transition-colors uppercase tracking-widest cursor-pointer underline decoration-2 underline-offset-4"
                  >
                    ¿Olvidaste la contraseña?
                  </button>
                )}
              </div>
            )}

            {error && (
              <div role="alert" className="p-3 bg-quest-red/10 border-2 border-quest-red text-quest-red text-[8px] anim-slide-in">
                Error: {error}
              </div>
            )}

            {notice && (
              <div role="status" className="p-3 bg-quest-cyan/10 border-2 border-quest-cyan text-quest-cyan text-[8px] anim-slide-in">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className={`w-full py-4 text-[10px] ${mode === 'signup' || mode === 'update' ? 'btn-pixel-gold' : 'btn-pixel-green'} disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {loading ? 'CARGANDO...' : copy.submit}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t-2 border-quest-border/30 text-center">
            {mode === 'login' && (
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="text-quest-cyan text-[8px] hover:text-white transition-colors uppercase tracking-widest cursor-pointer underline decoration-2 underline-offset-4"
              >
                ¿No tienes cuenta? Regístrate
              </button>
            )}
            {mode === 'signup' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-quest-cyan text-[8px] hover:text-white transition-colors uppercase tracking-widest cursor-pointer underline decoration-2 underline-offset-4"
              >
                ¿Ya tienes cuenta? Inicia Sesión
              </button>
            )}
            {(mode === 'recover' || mode === 'update') && (
              <button
                type="button"
                onClick={async () => {
                  if (mode === 'update') {
                    await supabase.auth.signOut();
                    onRecoveryComplete?.();
                  }
                  switchMode('login');
                }}
                className="text-quest-cyan text-[8px] hover:text-white transition-colors uppercase tracking-widest cursor-pointer underline decoration-2 underline-offset-4"
              >
                Volver al inicio de sesión
              </button>
            )}
          </div>
        </div>

        <div className="mt-8 text-center">
          <p className="text-quest-textMuted text-[7px] tracking-tighter uppercase">
            v0.1.0 - BUILD 2026.02
          </p>
        </div>
      </div>

      <div className="crt" />
    </div>
  );
}
