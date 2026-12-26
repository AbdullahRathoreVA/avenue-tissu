// Makes the VAPID key pair for staff phone alerts (Web Push), on this computer, with Node's own WebCrypto, and prints
// the two commands that store it as Worker secrets. Run it once: node scripts/vapid-keys.ts
// Nothing is written to disk or sent anywhere. The private key is shown once: paste it straight into the wrangler
// prompt, then close the terminal. A new pair later means every phone has to turn alerts on again.
// --dev-vars prints the two lines for a local .dev.vars-style file instead (local tests use their own throwaway pair).
import { webcrypto } from 'node:crypto';

const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');
const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const pub = b64u(new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey)));
const priv = (await webcrypto.subtle.exportKey('jwk', pair.privateKey)).d!;

if (process.argv.includes('--dev-vars')) {
  console.log(`VAPID_PUBLIC_KEY=${pub}\nVAPID_PRIVATE_KEY=${priv}`);
} else {
  console.log(`VAPID key pair for staff phone alerts (P-256). Run these two commands in the project folder and paste each value when asked:

  npx.cmd --yes wrangler@4 secret put VAPID_PUBLIC_KEY
    value: ${pub}

  npx.cmd --yes wrangler@4 secret put VAPID_PRIVATE_KEY
    value: ${priv}

The public key is not secret (phones receive it). Keep the private key nowhere else: if it leaks, make a new pair.
Optional: VAPID_SUBJECT (a mailto: or https: address the push services may use to reach the shop); without it the
shop's own address is used.`);
}
