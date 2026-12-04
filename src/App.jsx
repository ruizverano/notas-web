import { useEffect, useState } from 'react'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore'
import { auth, db, googleProvider } from './firebase'
import './App.css'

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
  const [notesError, setNotesError] = useState('')
  const [notesBusy, setNotesBusy] = useState(false)

  // Escucha si hay sesión iniciada (Auth como backend).
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser)
      setAuthReady(true)
    })
    return unsub
  }, [])

  // Cuando hay usuario, escucha sus notas en tiempo real (Firestore).
  useEffect(() => {
    if (!user) {
      setNotes([])
      return undefined
    }

    const notesQuery = query(
      collection(db, 'users', user.uid, 'notes'),
      orderBy('createdAt', 'desc'),
    )

    const unsub = onSnapshot(
      notesQuery,
      (snap) => {
        setNotes(
          snap.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          })),
        )
        setNotesError('')
      },
      (err) => {
        setNotesError(err.message)
      },
    )

    return unsub
  }, [user])

  async function handleAuthSubmit(event) {
    event.preventDefault()
    setAuthError('')
    setAuthBusy(true)

    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password)
      } else {
        await createUserWithEmailAndPassword(auth, email.trim(), password)
      }
      setPassword('')
    } catch (err) {
      setAuthError(err.message)
    } finally {
      setAuthBusy(false)
    }
  }

  // OAuth: Google autentica; Firebase crea/recupera el usuario y la sesión.
  async function handleGoogleSignIn() {
    setAuthError('')
    setAuthBusy(true)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (err) {
      // El usuario cerró la ventana: no es un fallo de configuración.
      if (err.code !== 'auth/popup-closed-by-user') {
        setAuthError(err.message)
      }
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleAddNote(event) {
    event.preventDefault()
    if (!user || !noteText.trim()) return

    setNotesBusy(true)
    setNotesError('')

    try {
      await addDoc(collection(db, 'users', user.uid, 'notes'), {
        text: noteText.trim(),
        createdAt: serverTimestamp(),
      })
      setNoteText('')
    } catch (err) {
      setNotesError(err.message)
    } finally {
      setNotesBusy(false)
    }
  }

  async function handleDeleteNote(noteId) {
    if (!user) return
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'notes', noteId))
    } catch (err) {
      setNotesError(err.message)
    }
  }

  if (!authReady) {
    return (
      <main className="shell">
        <p className="muted">Conectando con Firebase…</p>
      </main>
    )
  }

  if (!user) {
    return (
      <main className="shell">
        <header className="hero-block">
          <p className="eyebrow">Firebase · plan Spark</p>
          <h1>Notas en la nube</h1>
          <p className="lede">
            Mini app de aprendizaje: Authentication guarda la sesión y Firestore
            guarda tus notas sin montar un servidor propio.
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
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>

          <label>
            Contraseña
            <input
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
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
            {user.displayName ? `${user.displayName} · ` : ''}
            {user.email}
          </p>
        </div>
        <button type="button" className="ghost" onClick={() => signOut(auth)}>
          Cerrar sesión
        </button>
      </header>

      <form className="panel compose" onSubmit={handleAddNote}>
        <label>
          Nueva nota
          <textarea
            rows={3}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Escribe algo y se guardará en Firestore…"
            required
          />
        </label>
        <button type="submit" className="primary" disabled={notesBusy}>
          {notesBusy ? 'Guardando…' : 'Guardar en Firestore'}
        </button>
      </form>

      {notesError ? <p className="error">{notesError}</p> : null}

      <section className="notes">
        {notes.length === 0 ? (
          <p className="muted empty">Aún no hay notas. Crea la primera.</p>
        ) : (
          notes.map((note) => (
            <article key={note.id} className="note">
              <p>{note.text}</p>
              <button
                type="button"
                className="ghost danger"
                onClick={() => handleDeleteNote(note.id)}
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
