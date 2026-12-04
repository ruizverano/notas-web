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
  updateDoc,
} from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { auth, db, googleProvider, storage } from './firebase'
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
  const [noteImage, setNoteImage] = useState(null)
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
      // 1) Crear la nota en Firestore (metadatos).
      const noteRef = await addDoc(collection(db, 'users', user.uid, 'notes'), {
        text: noteText.trim(),
        createdAt: serverTimestamp(),
      })

      // 2) Si hay imagen: subirla a Storage y guardar la URL en la nota.
      if (noteImage) {
        const imagePath = `users/${user.uid}/notes/${noteRef.id}/${noteImage.name}`
        const imageRef = ref(storage, imagePath)
        await uploadBytes(imageRef, noteImage)
        const imageUrl = await getDownloadURL(imageRef)
        await updateDoc(noteRef, { imageUrl, imagePath })
      }

      setNoteText('')
      setNoteImage(null)
      event.target.reset()
    } catch (err) {
      setNotesError(err.message)
    } finally {
      setNotesBusy(false)
    }
  }

  async function handleDeleteNote(note) {
    if (!user) return
    try {
      // Borrar archivo en Storage (si existía) y luego el documento.
      if (note.imagePath) {
        await deleteObject(ref(storage, note.imagePath))
      }
      await deleteDoc(doc(db, 'users', user.uid, 'notes', note.id))
    } catch (err) {
      // Si el archivo ya no está, igual borramos la nota.
      if (err.code === 'storage/object-not-found') {
        await deleteDoc(doc(db, 'users', user.uid, 'notes', note.id))
        return
      }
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
            Mini app de aprendizaje: Authentication, Firestore y Storage sin
            montar un servidor propio.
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
            placeholder="Escribe algo… opcionalmente adjunta una imagen"
            required
          />
        </label>

        <label>
          Imagen (opcional, máx. 5 MB)
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setNoteImage(e.target.files?.[0] ?? null)}
          />
        </label>

        {noteImage ? (
          <p className="muted">Archivo: {noteImage.name}</p>
        ) : null}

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
                {note.imageUrl ? (
                  <img
                    className="note-image"
                    src={note.imageUrl}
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
