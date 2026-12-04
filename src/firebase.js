import { initializeApp } from 'firebase/app'
import { getAnalytics, isSupported } from 'firebase/analytics'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

// Configuración pública de la app web (no es un secreto de servidor).
// La seguridad real la dan las reglas de Auth/Firestore en la consola.
const firebaseConfig = {
  apiKey: 'AIzaSyDABJGAIjaj1jNqc5td7tCYV6QbtCPxElI',
  authDomain: 'prueba-3d0cc.firebaseapp.com',
  projectId: 'prueba-3d0cc',
  storageBucket: 'prueba-3d0cc.firebasestorage.app',
  messagingSenderId: '346701116191',
  appId: '1:346701116191:web:0a5d03ffc4c644228af62a',
  measurementId: 'G-RS0JRLLECX',
}

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)
export const googleProvider = new GoogleAuthProvider()

// Analytics solo en navegador (evita errores en build/SSR).
isSupported().then((ok) => {
  if (ok) getAnalytics(app)
})
