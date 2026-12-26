const enc = new TextEncoder();
function encode(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
function decode(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}
async function key(pass: string, salt: Uint8Array<ArrayBuffer>) {
  if (pass.length < 12) throw Error('Choose at least 12 characters');
  const base = await crypto.subtle.importKey(
    'raw',
    enc.encode(pass),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', iterations: 600000, hash: 'SHA-256', salt },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function seal(data: unknown, pass: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await key(pass, salt),
    enc.encode(JSON.stringify(data)),
  );
  return {
    format: 'MuneemJi-locked-v1',
    salt: encode(salt),
    iv: encode(iv),
    payload: encode(new Uint8Array(ciphertext)),
  };
}
export async function unseal(
  input: Awaited<ReturnType<typeof seal>>,
  pass: string,
) {
  if (input.format !== 'MuneemJi-locked-v1') throw Error('Unknown backup');
  const iv = decode(input.iv),
    salt = decode(input.salt);
  if (iv.length !== 12 || salt.length !== 16) throw Error('Invalid backup');
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    await key(pass, salt),
    decode(input.payload),
  );
  return JSON.parse(new TextDecoder().decode(bytes));
}
