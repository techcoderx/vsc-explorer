import { expect, describe, it } from 'vitest'
import {
  DEFAULT_DERIVATION_PATH,
  HIVE_NETWORK_INDEX,
  HIVE_ROLE_INDEX,
  base58Decode,
  base58Encode,
  buildDerivationPath,
  deriveHiveKey,
  generateSeedPhrase,
  getPublicKeyFromWif,
  isValidSeedPhrase,
  normalizeDerivationPath,
  privateKeyFromWif,
  privateKeyToWif,
  publicKeyFromString,
  publicKeyToString,
  seedPhraseToSeed
} from '../src/keygen'

// Standard BIP39 test vector (TREZOR), the same phrase used by the BIP32 suites.
const VECTOR_PHRASE =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const VECTOR_PASSPHRASE = 'TREZOR'

// Expected key pairs at the default account and key index, cross-checked against
// an independent BIP32 implementation and SLIP-0048's role indices.
const VECTOR_KEYS: { [role: string]: { path: string; privateKey: string; publicKey: string } } = {
  owner: {
    path: "m/48'/13'/0'/0'/0'",
    privateKey: '5J2x5NM4RmWeLU1XvMCuD5GxiT8txusj3TPnMyBXWwMDgfHUcxs',
    publicKey: 'STM7z4JLAdLrDpKGqfxL2NXHjeZVF1D1oBVxSTHcdnTQuRTUEAtWX'
  },
  active: {
    path: "m/48'/13'/1'/0'/0'",
    privateKey: '5JzZDmTJdhEUTQKdP5sgYFnht9VG6iXpPuvw42cSv7jDd9joL6g',
    publicKey: 'STM8cBvb2vRZzPjAbqTj51AbF2msVjU8M6pGZHQmRmt5GJbxDH4um'
  },
  memo: {
    path: "m/48'/13'/3'/0'/0'",
    privateKey: '5KVkgZ8nChxjP5JriXdMK2kT8yFFdtwJRGoCMRGCixs6uWemCNu',
    publicKey: 'STM5oeTEixBrMq6TUpEki2RYJ5tTkyBuKRv5wNB5b5U5WCxpbftPf'
  },
  posting: {
    path: "m/48'/13'/4'/0'/0'",
    privateKey: '5JuJkXb4ueq2g7fozig9FpKRg9agMk8ZcxBWudSZZ5MFrwSRTwG',
    publicKey: 'STM6UAW5PmntXrRUHEAvkvnAxcjPfvRQzcYM81S4bZgDLcSK1kg3M'
  }
}

describe('keygen base58', () => {
  it('round trips bytes including leading zeros', () => {
    const bytes = Uint8Array.from([0, 0, 1, 2, 3, 255, 254, 0, 42])
    expect(Array.from(base58Decode(base58Encode(bytes)))).toEqual(Array.from(bytes))
  })

  it('rejects non base58 characters', () => {
    expect(() => base58Decode('0OIl')).toThrow(/Invalid base58 character/)
  })
})

describe('keygen wif codec', () => {
  it('round trips a 32 byte private key', async () => {
    const privateKey = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) % 256)
    const wif = await privateKeyToWif(privateKey)
    expect(wif.startsWith('5')).toBe(true)
    expect(Array.from(await privateKeyFromWif(wif))).toEqual(Array.from(privateKey))
  })

  it('encodes the version byte and checksum expected by Hive', async () => {
    const wif = await privateKeyToWif(new Uint8Array(32))
    const decoded = base58Decode(wif)
    expect(decoded.length).toBe(37)
    expect(decoded[0]).toBe(0x80)
  })

  it('rejects a corrupted checksum', async () => {
    const wif = await privateKeyToWif(new Uint8Array(32).fill(9))
    const corrupted = wif.slice(0, -1) + (wif.endsWith('a') ? 'b' : 'a')
    await expect(privateKeyFromWif(corrupted)).rejects.toThrow()
  })

  it('rejects a private key that is not 32 bytes', async () => {
    await expect(privateKeyToWif(new Uint8Array(31))).rejects.toThrow(/32 bytes/)
  })
})

describe('keygen public key codec', () => {
  it('round trips a compressed public key', async () => {
    const publicKey = await getPublicKeyFromWif(VECTOR_KEYS.owner.privateKey)
    expect(publicKey).toBe(VECTOR_KEYS.owner.publicKey)
    expect(Array.from(await publicKeyFromString(publicKey))).toHaveLength(33)
    expect(await publicKeyToString(await publicKeyFromString(publicKey))).toBe(publicKey)
  })

  it('rejects a public key without the STM prefix', async () => {
    await expect(publicKeyFromString('6fXGeLxsPuXV47fffnfMHZPy7QgP4kZKiv5JgJmaxbf89zADrx')).rejects.toThrow(/prefix/)
  })
})

describe('keygen seed phrase', () => {
  it('generates a valid 12 word phrase', async () => {
    const phrase = await generateSeedPhrase()
    expect(phrase.split(' ')).toHaveLength(12)
    expect(await isValidSeedPhrase(phrase)).toBe(true)
  })

  it('generates a distinct phrase on each call', async () => {
    const [a, b] = await Promise.all([generateSeedPhrase(), generateSeedPhrase()])
    expect(a).not.toBe(b)
  })

  it('accepts and normalizes case, extra spaces and newlines', async () => {
    expect(await isValidSeedPhrase(`  ${VECTOR_PHRASE.toUpperCase().replace(/ /g, '\n  ')} `)).toBe(true)
    const seed = await seedPhraseToSeed(`  ${VECTOR_PHRASE.toUpperCase().replace(/ /g, '   ')}  `)
    expect(seed).toEqual(await seedPhraseToSeed(VECTOR_PHRASE))
  })

  it('rejects an unknown word and a wrong word count', async () => {
    expect(await isValidSeedPhrase(VECTOR_PHRASE.replace('about', 'zzzz'))).toBe(false)
    expect(await isValidSeedPhrase('abandon abandon abandon')).toBe(false)
    await expect(seedPhraseToSeed('abandon abandon abandon')).rejects.toThrow(/invalid seed phrase/)
  })

  it('derives the documented seed for the BIP39 vector', async () => {
    const seed = await seedPhraseToSeed(VECTOR_PHRASE)
    expect(Buffer.from(seed).toString('hex')).toBe(
      '5eb00bbddcf069084889a8ab9155568165f5c453ccb85e70811aaed6f6da5fc19a5ac40b389cd370d086206dec8aa6c43daea6690f20ad3d8d48b2d2ce9e38e4'
    )
  })

  it('changes the seed when a passphrase is supplied', async () => {
    const withPassphrase = await seedPhraseToSeed(VECTOR_PHRASE, VECTOR_PASSPHRASE)
    expect(Buffer.from(withPassphrase).toString('hex').slice(0, 32)).toBe('c55257c360c07c72029aebc1b53c05ed')
    expect(withPassphrase).not.toEqual(await seedPhraseToSeed(VECTOR_PHRASE))
  })
})

describe('keygen slip-48 path', () => {
  it('uses the network index Hive wallets and Ledger use', () => {
    expect(HIVE_NETWORK_INDEX).toBe(13)
  })

  it('maps roles to the SLIP-0048 indices registered for Hive', () => {
    // Posting is 4 rather than 2, and memo is 3.
    expect(HIVE_ROLE_INDEX).toEqual({ owner: 0, active: 1, memo: 3, posting: 4 })
  })

  it('builds the role, account and key indices into the path', () => {
    expect(buildDerivationPath('owner', 0, 0)).toBe("m/48'/13'/0'/0'/0'")
    expect(buildDerivationPath('active', 0, 0)).toBe("m/48'/13'/1'/0'/0'")
    expect(buildDerivationPath('memo', 0, 0)).toBe("m/48'/13'/3'/0'/0'")
    expect(buildDerivationPath('posting', 0, 0)).toBe("m/48'/13'/4'/0'/0'")
    expect(buildDerivationPath('posting', 3, 5)).toBe("m/48'/13'/4'/3'/5'")
  })

  it('defaults to the first owner key', () => {
    expect(DEFAULT_DERIVATION_PATH).toBe("m/48'/13'/0'/0'/0'")
  })

  it('normalizes a trailing slash and a bare master path', () => {
    expect(normalizeDerivationPath("  m/48'/13'/0'/0'/0'/  ")).toBe("m/48'/13'/0'/0'/0'")
    expect(normalizeDerivationPath('m/')).toBe('m')
    expect(normalizeDerivationPath('M')).toBe('m')
  })

  it('rejects malformed paths', () => {
    expect(() => normalizeDerivationPath('48h/13h/0h')).toThrow(/invalid derivation path/)
    expect(() => normalizeDerivationPath('m/48/abc')).toThrow(/invalid derivation path/)
    expect(() => normalizeDerivationPath('m/-1')).toThrow(/invalid derivation path/)
    expect(() => normalizeDerivationPath('m/1/2/3;drop')).toThrow(/invalid derivation path/)
  })
})

describe('keygen derivation', () => {
  it('derives a single key pair for the selected role and indices', async () => {
    const key = await deriveHiveKey(VECTOR_PHRASE, buildDerivationPath('posting', 0, 0), '', 'posting')
    expect(key).toEqual({ role: 'posting', ...VECTOR_KEYS.posting })
  })

  it('derives the expected key for every role', async () => {
    for (const role of ['owner', 'active', 'posting', 'memo'] as const) {
      const key = await deriveHiveKey(VECTOR_PHRASE, buildDerivationPath(role, 0, 0), '', role)
      expect(key.path).toBe(VECTOR_KEYS[role].path)
      expect(key.privateKey).toBe(VECTOR_KEYS[role].privateKey)
      expect(key.publicKey).toBe(VECTOR_KEYS[role].publicKey)
    }
  })

  it('gives every role a distinct key', async () => {
    const keys = await Promise.all(
      (['owner', 'active', 'posting', 'memo'] as const).map((role) => deriveHiveKey(VECTOR_PHRASE, buildDerivationPath(role, 0, 0), '', role))
    )
    expect(new Set(keys.map((k) => k.privateKey)).size).toBe(4)
    expect(new Set(keys.map((k) => k.publicKey)).size).toBe(4)
  })

  it('returns a public key that matches its private key', async () => {
    const key = await deriveHiveKey(VECTOR_PHRASE, buildDerivationPath('active', 0, 0), '', 'active')
    expect(await getPublicKeyFromWif(key.privateKey)).toBe(key.publicKey)
  })

  it('honours the account and key index', async () => {
    const key = await deriveHiveKey(VECTOR_PHRASE, buildDerivationPath('active', 1, 2), '', 'active')
    expect(key.path).toBe("m/48'/13'/1'/1'/2'")
    expect(key.privateKey).toBe('5JSbbHQrYf5TksYnkbgFo9qq8qGGLwtHeS6xq66XKiQsy5ukyT5')
    expect(key.publicKey).toBe('STM7WwerskNkyt11ZAGar38KigT3rAGZ2UyQkyaiht5kFVAJGqYwb')
  })

  it('honours a custom path', async () => {
    const key = await deriveHiveKey(VECTOR_PHRASE, "m/48'/13'/2'/0'/0'", '', 'posting')
    expect(key.role).toBe('posting')
    expect(key.path).toBe("m/48'/13'/2'/0'/0'")
    expect(key.publicKey).not.toBe(VECTOR_KEYS.posting.publicKey)
  })

  it('changes the key when a passphrase is supplied', async () => {
    const key = await deriveHiveKey(VECTOR_PHRASE, DEFAULT_DERIVATION_PATH, VECTOR_PASSPHRASE, 'owner')
    expect(key.privateKey).toBe('5KFLviQiKSZYwDcGoBETMGAZF12Gvg4DgkEfFejMzcZdDQU9YtC')
    expect(key.privateKey).not.toBe(VECTOR_KEYS.owner.privateKey)
  })

  it('rejects an account or key index outside the hardened range', async () => {
    // Indices at or above 2^31 are parsed as hardened by BIP32 and are refused.
    await expect(deriveHiveKey(VECTOR_PHRASE, "m/48'/13'/0'/0'/2147483648'")).rejects.toThrow()
  })

  it('rejects an invalid seed phrase before deriving', async () => {
    await expect(deriveHiveKey('not a real seed phrase', DEFAULT_DERIVATION_PATH)).rejects.toThrow(/invalid seed phrase/)
  })
})
