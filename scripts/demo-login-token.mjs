import { createInterface } from 'node:readline';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, inMemoryPersistence, setPersistence, signInWithEmailAndPassword } from 'firebase/auth';

const PROJECT = 'demo-digitalizandomx';
const HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (process.env.APP_ENV !== 'development' || process.env.FIREBASE_PROJECT_ID !== PROJECT
  || !HOST || !/^(localhost|127\.0\.0\.1):\d{1,5}$/.test(HOST) || !process.stdin.isTTY) {
  console.error('Bloqueado: este comando requiere terminal interactiva y Auth Emulator local del proyecto demo-digitalizandomx.');
  process.exit(1);
}

function ask(question) {
  const readline = createInterface({ input: process.stdin, output: process.stderr });
  return new Promise((resolve) => readline.question(question, (answer) => { readline.close(); resolve(answer.trim()); }));
}

function askSecret(question) {
  process.stderr.write(question);
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    const onData = (chunk) => {
      const character = chunk.toString('utf8');
      if (character === '\u0003') { cleanup(); reject(new Error('Cancelado.')); return; }
      if (character === '\r' || character === '\n') { process.stderr.write('\n'); cleanup(); resolve(value); return; }
      if (character === '\u0008' || character === '\u007f') value = value.slice(0, -1);
      else value += character;
    };
    function cleanup() { stdin.off('data', onData); stdin.setRawMode(false); stdin.pause(); }
    stdin.on('data', onData);
  });
}

const email = await ask('Correo de Auth Emulator: ');
const password = await askSecret('Contraseña (no se mostrará): ');
const app = initializeApp({ apiKey: 'demo-api-key', authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT }, `demo-token-${crypto.randomUUID()}`);
try {
  const auth = getAuth(app);
  await setPersistence(auth, inMemoryPersistence);
  connectAuthEmulator(auth, `http://${HOST}`, { disableWarnings: true });
  const credential = await signInWithEmailAndPassword(auth, email, password);
  if (!credential.user.emailVerified) throw new Error('La cuenta debe tener el correo verificado en Auth Emulator.');
  // stdout is intentionally token-only so callers can capture it without printing it.
  process.stdout.write(await credential.user.getIdToken(true));
} catch {
  console.error('No fue posible autenticar la cuenta verificada en Auth Emulator.');
  process.exitCode = 1;
} finally {
  await deleteApp(app);
}
