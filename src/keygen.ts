/**
 * Hive key derivation from a BIP39 seed phrase.
 *
 * Every cryptographic dependency is imported dynamically so that the wallet
 * codecs, wordlist and curve arithmetic only reach the browser bundle when a
 * user actually opens the key generator page. The WIF and public key formats
 * mirror the self-contained helpers used by aioha's external signers so keys
 * generated here are interchangeable with Keychain, dhive, wax and beekeeper.
 */

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const BASE58_MAP = new Map<string, number>([...BASE58_ALPHABET].map((c, i) => [c, i]))

/**
 * Hive's BIP-48 network index. Wallets and the Ledger app follow the Steem-era
 * value 13 rather than the 3054 registered in SLIP-0048, so 13 is used here for
 * interoperability with Keychain, Vessel, beem and Ledger.
 */
export const HIVE_NETWORK_INDEX = 13

/**
 * SLIP-0048 role indices for Hive. Note that posting is 4, not 2, and that memo
 * is 3. These values come from SLIP-0048's registered network table and match
 * the `SlipRole` enum used by aioha's Ledger provider.
 */
export const HIVE_ROLE_INDEX: { [role in HiveKeyRole]: number } = {
  owner: 0,
  active: 1,
  memo: 3,
  posting: 4
}

/** Hive key roles, in the order they are displayed. */
export const HIVE_KEY_ROLES = ['owner', 'active', 'posting', 'memo'] as const

export type HiveKeyRole = (typeof HIVE_KEY_ROLES)[number]

export interface HiveKeyPair {
  role: HiveKeyRole
  path: string
  privateKey: string
  publicKey: string
}

/** Builds the SLIP-0048 derivation path for one role key. */
export const buildDerivationPath = (role: HiveKeyRole, accountIndex: number, keyIndex: number): string =>
  `m/48'/${HIVE_NETWORK_INDEX}'/${HIVE_ROLE_INDEX[role]}'/${accountIndex}'/${keyIndex}'`

export const DEFAULT_DERIVATION_PATH = buildDerivationPath('owner', 0, 0)

const concatBytes = (...arrays: Uint8Array[]): Uint8Array => {
  const length = arrays.reduce((size, array) => size + array.length, 0)
  const result = new Uint8Array(length)
  let offset = 0
  for (const array of arrays) {
    result.set(array, offset)
    offset += array.length
  }
  return result
}

const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

export const base58Encode = (bytes: Uint8Array): string => {
  let zeros = 0
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++
  const digits: number[] = []
  for (const byte of bytes) {
    let carry = byte
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8
      digits[i] = carry % 58
      carry = (carry / 58) | 0
    }
    while (carry > 0) {
      digits.push(carry % 58)
      carry = (carry / 58) | 0
    }
  }
  let result = '1'.repeat(zeros)
  for (let i = digits.length - 1; i >= 0; i--) result += BASE58_ALPHABET[digits[i]]
  return result
}

export const base58Decode = (encoded: string): Uint8Array => {
  const bytes: number[] = []
  for (const char of encoded) {
    let carry = BASE58_MAP.get(char)
    if (carry === undefined) throw new Error(`Invalid base58 character '${char}'`)
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58
      bytes[i] = carry & 0xff
      carry >>= 8
    }
    while (carry > 0) {
      bytes.push(carry & 0xff)
      carry >>= 8
    }
  }
  let zeros = 0
  while (zeros < encoded.length && encoded[zeros] === '1') zeros++
  const result = new Uint8Array(bytes.length + zeros)
  result.set(bytes.reverse(), zeros)
  return result
}

/** Parses a Hive WIF private key into its 32-byte scalar. */
export const privateKeyFromWif = async (wif: string): Promise<Uint8Array> => {
  const { sha256 } = await import('@noble/hashes/sha2.js')
  const decoded = base58Decode(wif)
  if (decoded.length !== 37 || decoded[0] !== 0x80) throw new Error('invalid private key WIF')
  const payload = decoded.subarray(0, 33)
  const checksum = decoded.subarray(33)
  if (!bytesEqual(checksum, sha256(sha256(payload)).subarray(0, 4))) throw new Error('invalid private key WIF checksum')
  return payload.subarray(1)
}

/** Encodes a 32-byte private key scalar into a Hive WIF string. */
export const privateKeyToWif = async (privateKey: Uint8Array): Promise<string> => {
  if (privateKey.length !== 32) throw new Error('private key must be 32 bytes')
  const { sha256 } = await import('@noble/hashes/sha2.js')
  const payload = concatBytes(Uint8Array.of(0x80), privateKey)
  return base58Encode(concatBytes(payload, sha256(sha256(payload)).subarray(0, 4)))
}

/** Parses a Hive public key (STM-prefixed) into its 33-byte compressed form. */
export const publicKeyFromString = async (publicKey: string): Promise<Uint8Array> => {
  const { ripemd160 } = await import('@noble/hashes/legacy.js')
  if (!publicKey.startsWith('STM')) throw new Error('invalid public key prefix')
  const decoded = base58Decode(publicKey.slice(3))
  if (decoded.length !== 37) throw new Error('invalid public key length')
  const payload = decoded.subarray(0, 33)
  if (!bytesEqual(decoded.subarray(33), ripemd160(payload).subarray(0, 4))) throw new Error('invalid public key checksum')
  return payload
}

/** Formats a 33-byte compressed public key as a STM-prefixed Hive public key. */
export const publicKeyToString = async (publicKey: Uint8Array): Promise<string> => {
  const { ripemd160 } = await import('@noble/hashes/legacy.js')
  return 'STM' + base58Encode(concatBytes(publicKey, ripemd160(publicKey).subarray(0, 4)))
}

/** Derives the public key for a WIF private key. */
export const getPublicKeyFromWif = async (wif: string): Promise<string> => {
  const { secp256k1 } = await import('@noble/curves/secp256k1')
  return publicKeyToString(secp256k1.getPublicKey(await privateKeyFromWif(wif), true))
}

/**
 * Generates a random 12-word BIP39 seed phrase.
 *
 * @param strength Entropy in bits, a multiple of 32 between 128 and 256
 */
export const generateSeedPhrase = async (strength: number = 128): Promise<string> => {
  const [{ generateMnemonic }, { wordlist }] = await Promise.all([
    import('@scure/bip39'),
    import('@scure/bip39/wordlists/english')
  ])
  return generateMnemonic(wordlist, strength)
}

/** Normalizes a seed phrase for BIP39 validation and seed derivation. */
const normalizeSeedPhrase = (phrase: string): string => phrase.trim().toLowerCase().split(/\s+/).join(' ')

/**
 * Converts a BIP39 seed phrase into its 64-byte seed.
 *
 * @param phrase Space or newline separated seed words
 * @param passphrase Optional BIP39 passphrase (the "25th word")
 */
export const seedPhraseToSeed = async (phrase: string, passphrase: string = ''): Promise<Uint8Array> => {
  const { mnemonicToSeedSync, validateMnemonic } = await import('@scure/bip39')
  const { wordlist } = await import('@scure/bip39/wordlists/english')
  const mnemonic = normalizeSeedPhrase(phrase)
  if (!validateMnemonic(mnemonic, wordlist)) throw new Error('invalid seed phrase')
  return mnemonicToSeedSync(mnemonic, passphrase)
}

/**
 * Validates a derivation path and confirms it is a Hive BIP-48 role path.
 *
 * @returns The normalized path, without a trailing slash
 */
export const normalizeDerivationPath = (path: string): string => {
  const trimmed = path.trim().replace(/[mM]$/, 'm').replace(/\/+$/, '') || 'm'
  if (!/^m(\/\d+'?)*$/.test(trimmed)) throw new Error('invalid derivation path')
  return trimmed
}

/**
 * Derives a single Hive key pair from a seed phrase.
 *
 * This mirrors how the Ledger app derives one key at a time: the caller picks a
 * role together with an account and key index, and exactly one key pair comes
 * back rather than the whole set of role keys.
 *
 * @param phrase Space or newline separated seed words
 * @param path BIP32 derivation path, e.g. `m/48'/13'/4'/0'/0'` for posting
 * @param passphrase Optional BIP39 passphrase
 * @param role Role the path was built for, recorded on the result
 */
export const deriveHiveKey = async (
  phrase: string,
  path: string,
  passphrase: string = '',
  role: HiveKeyRole = 'owner'
): Promise<HiveKeyPair> => {
  const { HDKey } = await import('@scure/bip32')
  const normalizedPath = normalizeDerivationPath(path)
  const node = HDKey.fromMasterSeed(await seedPhraseToSeed(phrase, passphrase)).derive(normalizedPath)
  if (!node.privateKey) throw new Error('derived node has no private key')
  const privateKey = await privateKeyToWif(node.privateKey)
  return {
    role,
    path: normalizedPath,
    privateKey,
    publicKey: await getPublicKeyFromWif(privateKey)
  }
}

/** Checks whether a seed phrase is a valid BIP39 mnemonic. */
export const isValidSeedPhrase = async (phrase: string): Promise<boolean> => {
  const { validateMnemonic } = await import('@scure/bip39')
  const { wordlist } = await import('@scure/bip39/wordlists/english')
  return validateMnemonic(normalizeSeedPhrase(phrase), wordlist)
}
