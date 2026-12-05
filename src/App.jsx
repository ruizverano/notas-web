import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import './App.css'

function publicImageUrl(imagePath) {
  if (!imagePath) return null
  const { data } = supabase.storage.from('note-images').getPublicUrl(imagePath)
  return data.publicUrl
}

function App() {
  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)

  const [notes, setNotes] = useState([])
  const [noteText, setNoteText] = useState('')
  const [noteImage, setNoteImage] = useState(null)
  const [fileKey, setFileKey] = useState(0)
  const [notesError, setNotesError] = useState('')
  const [notesBusy, setNotesBusy] = useState(false)

  // Sesión Supabase (equivalente a onAuthStateChanged de Firebase).
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
      setAuthReady(true)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthReady(true)
    })

    return () => subscription.unsubscribe()
  }, [])

  async function loadNotes(userId) {
    const { data, error } = await supabase
      .from('notes')
      .select('id, text, image_path, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })

    if (error) {
      setNotesError(
        [error.message, error.code, error.details, error.hint]
          .filter(Boolean)
          .join(' · '),
      )
      return
    }
    setNotes(data ?? [])
    setNotesError('')
  }

  // Carga inicial + realtime (si la tabla está en supabase_realtime).
  useEffect(() => {
    if (!user) {
      setNotes([])
      return undefined
    }

    loadNotes(user.id)

    const channel = supabase
      .channel(`notes-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notes',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          loadNotes(user.id)
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [user])

  async function handleAuthSubmit(event) {
    event.preventDefault()
    setAuthError('')
    setAuthBusy(true)

    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        })
        if (error) throw error
        // Confirm email activo: no hay sesión hasta verificar el correo.
        if (!data.session) {
          setAuthError(
            'Cuenta creada. Revisa tu email para confirmar, o desactiva “Confirm email” en Supabase → Authentication → Providers → Email.',
          )
          setPassword('')
          return
        }
      }
      setPassword('')
    } catch (err) {
      const detail = [err.message, err.code].filter(Boolean).join(' · ')
      setAuthError(detail)
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleGoogleSignIn() {
    setAuthError('')
    setAuthBusy(true)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      })
      if (error) throw error
    } catch (err) {
      setAuthError(err.message)
      setAuthBusy(false)
    }
  }

  async function handleAddNote(event) {
    event.preventDefault()
    if (!user || !noteText.trim()) return

    if (noteImage) {
      if (!noteImage.type.startsWith('image/')) {
        setNotesError('Solo se permiten imágenes.')
        return
      }
      if (noteImage.size > 5 * 1024 * 1024) {
        setNotesError('La imagen debe pesar menos de 5 MB.')
        return
      }
    }

    setNotesBusy(true)
    setNotesError('')

    try {
      let imagePath = null

      if (noteImage) {
        const safeName = noteImage.name.replace(/[^\w.\-]+/g, '_')
        imagePath = `${user.id}/${crypto.randomUUID()}-${safeName}`
        const { error: uploadError } = await supabase.storage
          .from('note-images')
          .upload(imagePath, noteImage, {
            cacheControl: '3600',
            upsert: false,
            contentType: noteImage.type,
          })
        if (uploadError) throw uploadError
      }

      const { data, error } = await supabase
        .from('notes')
        .insert({
          user_id: user.id,
          text: noteText.trim(),
          image_path: imagePath,
        })
        .select('id, text, image_path, created_at')
        .single()
      if (error) throw error

      // Actualiza la UI al instante (no depende solo de Realtime).
      setNotes((prev) => [data, ...prev])
      setNoteText('')
      setNoteImage(null)
      setFileKey((key) => key + 1)
    } catch (err) {
      setNotesError(err.message)
    } finally {
      setNotesBusy(false)
    }
  }

  async function handleDeleteNote(note) {
    if (!user) return
    try {
      if (note.image_path) {
        await supabase.storage.from('note-images').remove([note.image_path])
      }
      const { error } = await supabase.from('notes').delete().eq('id', note.id)
      if (error) throw error
      setNotes((prev) => prev.filter((item) => item.id !== note.id))
    } catch (err) {
      setNotesError(err.message)
    }
  }

  if (!authReady) {
    return (
      <main className="shell">
        <p className="muted">Conectando con Supabase…</p>
      </main>
    )
  }

  if (!user) {
    return (
      <main className="shell">
        <header className="hero-block">
          <p className="eyebrow">Supabase · free tier</p>
          <h1>Notas en la nube</h1>
          <p className="lede">
            Misma idea que Firebase, con Postgres + Auth + Storage. Las reglas
            viven en SQL (RLS).
          </p>
        </header>

        <form className="panel" onSubmit={handleAuthSubmit}>
          <div className="tabs">
            <button
              type="button"
              className={mode === 'login' ? 'tab active' : 'tab'}
              onClick={() => {
                setMode('login')
                setAuthError('')
              }}
            >
              Entrar
            </button>
            <button
              type="button"
              className={mode === 'register' ? 'tab active' : 'tab'}
              onClick={() => {
                setMode('register')
                setAuthError('')
              }}
            >
              Crear cuenta
            </button>
          </div>

          <label>
            Email
            <input
              type="email"
              autoComplete="email"
              value={email ?? ''}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>

          <label>
            Contraseña
            <input
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password ?? ''}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
            />
          </label>

          {authError ? <p className="error">{authError}</p> : null}

          <button type="submit" className="primary" disabled={authBusy}>
            {authBusy
              ? 'Espera…'
              : mode === 'login'
                ? 'Iniciar sesión'
                : 'Registrarme'}
          </button>

          <div className="divider" role="separator">
            <span>o</span>
          </div>

          <button
            type="button"
            className="google"
            disabled={authBusy}
            onClick={handleGoogleSignIn}
          >
            Continuar con Google
          </button>
        </form>
      </main>
    )
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Sesión activa</p>
          <h1>Mis notas</h1>
          <p className="muted">
            {user.user_metadata?.full_name
              ? `${user.user_metadata.full_name} · `
              : ''}
            {user.email}
          </p>
        </div>
        <button
          type="button"
          className="ghost"
          onClick={() => supabase.auth.signOut()}
        >
          Cerrar sesión
        </button>
      </header>

      <form className="panel compose" onSubmit={handleAddNote}>
        <label>
          Nueva nota
          <textarea
            rows={3}
            value={noteText ?? ''}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Escribe algo… opcionalmente adjunta una imagen"
            required
          />
        </label>

        <label>
          Imagen (opcional, máx. 5 MB)
          <input
            key={fileKey}
            type="file"
            accept="image/*"
            onChange={(e) => setNoteImage(e.target.files?.[0] ?? null)}
          />
        </label>

        {noteImage ? <p className="muted">Archivo: {noteImage.name}</p> : null}

        <button type="submit" className="primary" disabled={notesBusy}>
          {notesBusy ? 'Guardando…' : 'Guardar nota'}
        </button>
      </form>

      {notesError ? <p className="error">{notesError}</p> : null}

      <section className="notes">
        {notes.length === 0 ? (
          <p className="muted empty">Aún no hay notas. Crea la primera.</p>
        ) : (
          notes.map((note) => (
            <article key={note.id} className="note">
              <div className="note-body">
                <p>{note.text}</p>
                {note.image_path ? (
                  <img
                    className="note-image"
                    src={publicImageUrl(note.image_path)}
                    alt="Adjunto de la nota"
                  />
                ) : null}
              </div>
              <button
                type="button"
                className="ghost danger"
                onClick={() => handleDeleteNote(note)}
              >
                Borrar
              </button>
            </article>
          ))
        )}
      </section>
    </main>
  )
}

export default App
