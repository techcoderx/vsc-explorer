import { expect, describe, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router'
import { createSystem, defaultConfig } from '@chakra-ui/react'
import { Provider } from '../src/components/ui/provider'
import { themeConfig } from '../src/styles/theme'
import { KeyGenerator } from '../src/components/pages/tools/KeyGenerator'

const mocks = vi.hoisted(() => ({
  errorToast: vi.fn(),
  successToast: vi.fn()
}))

vi.mock('../src/components/ui/toaster', () => ({
  toaster: { error: mocks.errorToast, success: mocks.successToast }
}))

vi.mock('../src/components/PageTitle', () => ({ PageTitle: () => null }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

const VECTOR_PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
// SLIP-0048 role indices: owner 0, active 1, memo 3, posting 4.
const OWNER_WIF = '5J2x5NM4RmWeLU1XvMCuD5GxiT8txusj3TPnMyBXWwMDgfHUcxs'
const OWNER_PUB = 'STM7z4JLAdLrDpKGqfxL2NXHjeZVF1D1oBVxSTHcdnTQuRTUEAtWX'
const POSTING_PUB = 'STM6UAW5PmntXrRUHEAvkvnAxcjPfvRQzcYM81S4bZgDLcSK1kg3M'

// Chakra's colour mode provider reads matchMedia, which jsdom does not implement.
vi.stubGlobal('matchMedia', (query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false
}))

const renderPage = () =>
  render(
    <HelmetProvider>
      <Provider system={createSystem(defaultConfig, themeConfig)} defaultTheme="dark">
        <MemoryRouter>
          <KeyGenerator />
        </MemoryRouter>
      </Provider>
    </HelmetProvider>
  )

const enterPhrase = (phrase = VECTOR_PHRASE) =>
  fireEvent.change(screen.getByPlaceholderText('keyGenerator.seedPhrasePlaceholder'), { target: { value: phrase } })

const derive = () => fireEvent.click(screen.getByText('keyGenerator.deriveKey'))

describe('KeyGenerator page', () => {
  beforeEach(() => {
    mocks.errorToast.mockClear()
  })

  it('renders the seed phrase, passphrase, role and index fields', () => {
    renderPage()
    expect(screen.getByText('keyGenerator.seedPhrase')).toBeInTheDocument()
    expect(screen.getByText('keyGenerator.passphrase')).toBeInTheDocument()
    expect(screen.getByText('keyGenerator.role')).toBeInTheDocument()
    expect(screen.getByText('keyGenerator.accountIndex')).toBeInTheDocument()
    expect(screen.getByText('keyGenerator.keyIndex')).toBeInTheDocument()
    expect(screen.getByDisplayValue("m/48'/13'/0'/0'/0'")).toBeInTheDocument()
  })

  it('offers the four Hive roles in the selector', () => {
    renderPage()
    const options = screen.getAllByRole('option').map((o) => (o as HTMLOptionElement).value)
    expect(options).toEqual(['owner', 'active', 'posting', 'memo'])
  })

  it('shows a warning about private key handling', () => {
    renderPage()
    expect(screen.getByText('keyGenerator.warning.title')).toBeInTheDocument()
  })

  it('generates a seed phrase into the field', async () => {
    renderPage()
    const textarea = screen.getByPlaceholderText('keyGenerator.seedPhrasePlaceholder') as HTMLTextAreaElement
    fireEvent.click(screen.getByText('keyGenerator.generateSeedPhrase'))
    await waitFor(() => expect(textarea.value.split(' ')).toHaveLength(12))
  })

  it('derives a single key pair and hides the private key by default', async () => {
    renderPage()
    enterPhrase()
    derive()

    await waitFor(() => expect(screen.getByText('keyGenerator.derivedKey')).toBeInTheDocument())
    expect(screen.getByDisplayValue(OWNER_PUB)).toBeInTheDocument()
    expect(screen.queryByDisplayValue(OWNER_WIF)).not.toBeInTheDocument()
    // Exactly one key pair, unlike the per-role set.
    expect(screen.getAllByText('keyGenerator.privateKey')).toHaveLength(1)
    expect(screen.getAllByText('keyGenerator.publicKey')).toHaveLength(1)
  })

  it('derives the posting key when posting is selected', async () => {
    renderPage()
    enterPhrase()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'posting' } })
    derive()

    await waitFor(() => expect(screen.getByDisplayValue(POSTING_PUB)).toBeInTheDocument())
    expect(screen.queryByDisplayValue(OWNER_PUB)).not.toBeInTheDocument()
    // The posting role uses index 4, not 2.
    expect(screen.getByDisplayValue("m/48'/13'/4'/0'/0'")).toBeInTheDocument()
  })

  it('reveals the private key after toggling visibility', async () => {
    renderPage()
    enterPhrase()
    derive()
    await waitFor(() => expect(screen.getByText('keyGenerator.showPrivateKey')).toBeInTheDocument())

    fireEvent.click(screen.getByText('keyGenerator.showPrivateKey'))
    await waitFor(() => expect(screen.getByDisplayValue(OWNER_WIF)).toBeInTheDocument())
  })

  it('updates the path when the role and indices change', () => {
    renderPage()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'memo' } })
    expect(screen.getByDisplayValue("m/48'/13'/3'/0'/0'")).toBeInTheDocument()

    const [accountInput, keyInput] = screen.getAllByRole('spinbutton') as HTMLInputElement[]
    fireEvent.change(accountInput, { target: { value: '2' } })
    expect(screen.getByDisplayValue("m/48'/13'/3'/2'/0'")).toBeInTheDocument()
    fireEvent.change(keyInput, { target: { value: '7' } })
    expect(screen.getByDisplayValue("m/48'/13'/3'/2'/7'")).toBeInTheDocument()
  })

  it('applies the passphrase to the derivation', async () => {
    renderPage()
    enterPhrase()
    fireEvent.change(screen.getByPlaceholderText('keyGenerator.passphrasePlaceholder'), { target: { value: 'TREZOR' } })
    derive()

    await waitFor(() => expect(screen.getByText('keyGenerator.derivedKey')).toBeInTheDocument())
    expect(screen.queryByDisplayValue(OWNER_PUB)).not.toBeInTheDocument()
  })

  it('applies a hand edited derivation path', async () => {
    renderPage()
    enterPhrase()
    fireEvent.change(screen.getByDisplayValue("m/48'/13'/0'/0'/0'"), { target: { value: "m/48'/13'/1'/0'/0'" } })
    derive()

    await waitFor(() => expect(screen.getByText('keyGenerator.derivedKey')).toBeInTheDocument())
    expect(screen.queryByDisplayValue(OWNER_PUB)).not.toBeInTheDocument()
  })

  it('resets the derivation path to the default', () => {
    renderPage()
    fireEvent.change(screen.getByDisplayValue("m/48'/13'/0'/0'/0'"), { target: { value: 'm/0' } })
    expect(screen.getByDisplayValue('m/0')).toBeInTheDocument()
    fireEvent.click(screen.getByText('keyGenerator.reset'))
    expect(screen.getByDisplayValue("m/48'/13'/0'/0'/0'")).toBeInTheDocument()
  })

  it('rejects an empty seed phrase with an error toast', async () => {
    renderPage()
    derive()
    await waitFor(() => expect(mocks.errorToast).toHaveBeenCalledWith({ title: 'keyGenerator.enterSeedPhrase' }))
    expect(screen.queryByText('keyGenerator.derivedKey')).not.toBeInTheDocument()
  })

  it('rejects an invalid seed phrase with an error toast', async () => {
    renderPage()
    enterPhrase('definitely not a valid seed phrase at all here now')
    derive()
    await waitFor(() => expect(mocks.errorToast).toHaveBeenCalledWith({ title: 'keyGenerator.invalidSeedPhrase' }))
    expect(screen.queryByText('keyGenerator.derivedKey')).not.toBeInTheDocument()
  })

  it('rejects an invalid derivation path with an error toast', async () => {
    renderPage()
    enterPhrase()
    fireEvent.change(screen.getByDisplayValue("m/48'/13'/0'/0'/0'"), { target: { value: 'nonsense' } })
    derive()
    await waitFor(() =>
      expect(mocks.errorToast).toHaveBeenCalledWith({
        title: 'keyGenerator.deriveError',
        description: 'invalid derivation path'
      })
    )
  })

  it('clamps a negative index to zero instead of building an invalid path', () => {
    renderPage()
    const [accountInput] = screen.getAllByRole('spinbutton') as HTMLInputElement[]
    fireEvent.change(accountInput, { target: { value: '-1' } })
    // A negative index would be parsed by the RPC as hardened, so it is clamped.
    expect(screen.getByDisplayValue("m/48'/13'/0'/0'/0'")).toBeInTheDocument()
  })

  it('rejects an out of range index written into the path', async () => {
    renderPage()
    enterPhrase()
    fireEvent.change(screen.getByDisplayValue("m/48'/13'/0'/0'/0'"), { target: { value: "m/48'/13'/0'/2147483648'/0'" } })
    derive()
    // The index exceeds the hardened range accepted by BIP32.
    await waitFor(() => expect(mocks.errorToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'keyGenerator.deriveError' })))
  })
})
