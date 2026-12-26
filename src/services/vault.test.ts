import { test, expect } from 'vitest';
import { seal, unseal } from './vault';
test('protected backups round-trip and reject a wrong password or modified contents', async () => {
  const pass = 'example test password';
  const fixture = { name: 'शर्मा जनरल स्टोर', amount: 2300 };
  const locked = await seal(fixture, pass);
  expect(JSON.stringify(locked)).not.toContain(fixture.name);
  expect(await unseal(locked, pass)).toEqual(fixture);
  await expect(unseal(locked, 'different test password')).rejects.toThrow();
  await expect(
    unseal({ ...locked, payload: 'AAAA' + locked.payload.slice(4) }, pass),
  ).rejects.toThrow();
});
