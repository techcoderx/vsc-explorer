import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LuWandSparkles } from 'react-icons/lu'
import { Alert, Badge, Box, Button, Card, Center, Field, Flex, Heading, HStack, Input, NativeSelect, Spinner, Stack, Text, Textarea } from '@chakra-ui/react'
import { PageTitle } from '../../PageTitle'
import { CopyButton } from '../../CopyButton'
import { InfoTip } from '../../ui/toggle-tip'
import { toaster } from '../../ui/toaster'
import { themeColorScheme } from '../../../settings'
import {
  DEFAULT_DERIVATION_PATH,
  deriveHiveKey,
  buildDerivationPath,
  generateSeedPhrase,
  HIVE_KEY_ROLES,
  HiveKeyPair,
  HiveKeyRole
} from '../../../keygen'

export const KeyGenerator = () => {
  const { t } = useTranslation('tools')
  const [phrase, setPhrase] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [path, setPath] = useState(DEFAULT_DERIVATION_PATH)
  const [role, setRole] = useState<HiveKeyRole>('owner')
  const [accountIndex, setAccountIndex] = useState('0')
  const [keyIndex, setKeyIndex] = useState('0')
  const [keyPair, setKeyPair] = useState<HiveKeyPair>()
  const [generating, setGenerating] = useState(false)
  const [deriving, setDeriving] = useState(false)
  const [showPrivateKey, setShowPrivateKey] = useState(false)

  // The path mirrors the role and index selectors, but stays editable so an
  // advanced path can be entered directly. A negative or non numeric index is
  // treated as zero while typing, and rejected on derive.
  const parseIndex = (value: string): number => {
    const index = parseInt(value, 10)
    return Number.isSafeInteger(index) && index > 0 ? index : 0
  }

  const selectRole = (next: HiveKeyRole) => {
    setRole(next)
    setPath(buildDerivationPath(next, parseIndex(accountIndex), parseIndex(keyIndex)))
  }

  const selectAccountIndex = (next: string) => {
    setAccountIndex(next)
    setPath(buildDerivationPath(role, parseIndex(next), parseIndex(keyIndex)))
  }

  const selectKeyIndex = (next: string) => {
    setKeyIndex(next)
    setPath(buildDerivationPath(role, parseIndex(accountIndex), parseIndex(next)))
  }

  const generateClicked = async () => {
    setGenerating(true)
    try {
      setPhrase(await generateSeedPhrase())
      setKeyPair(undefined)
      setShowPrivateKey(false)
    } catch (err) {
      toaster.error({ title: t('keyGenerator.generateError'), description: (err as Error).message })
    } finally {
      setGenerating(false)
    }
  }

  // Only one key pair is produced at a time, the way the Ledger app derives one
  // role key for a given account and key index on request. The path field is
  // authoritative, so a hand edited path is honoured as-is.
  const deriveClicked = async () => {
    if (!phrase.trim()) {
      toaster.error({ title: t('keyGenerator.enterSeedPhrase') })
      return
    }
    setDeriving(true)
    try {
      setKeyPair(await deriveHiveKey(phrase, path, passphrase, role))
      setShowPrivateKey(false)
    } catch (err) {
      setKeyPair(undefined)
      toaster.error({
        title: (err as Error).message === 'invalid seed phrase' ? t('keyGenerator.invalidSeedPhrase') : t('keyGenerator.deriveError'),
        description: (err as Error).message === 'invalid seed phrase' ? undefined : (err as Error).message
      })
    } finally {
      setDeriving(false)
    }
  }

  return (
    <>
      <PageTitle title="Key Generator" noindex />
      <Heading as="h1" size="5xl" fontWeight="normal">{t('keyGenerator.title')}</Heading>
      <Text mb={'6'}>{t('keyGenerator.description')}</Text>
      <Center>
        <Stack direction={'column'} gap={'6'} maxW={'4xl'} w={'100%'}>
          <Alert.Root status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t('keyGenerator.warning.title')}</Alert.Title>
              <Alert.Description>{t('keyGenerator.warning.description')}</Alert.Description>
            </Alert.Content>
          </Alert.Root>
          <Card.Root>
            <Card.Body>
              <Stack direction={'column'} gap={'5'}>
                <Field.Root>
                  <Field.Label>
                    {t('keyGenerator.seedPhrase')}
                    <InfoTip>{t('keyGenerator.seedPhraseTip')}</InfoTip>
                  </Field.Label>
                  <Stack direction={'column'} gap={'2'} w={'100%'}>
                    <Textarea
                      rows={3}
                      fontFamily={'mono'}
                      placeholder={t('keyGenerator.seedPhrasePlaceholder')}
                      value={phrase}
                      onChange={(e) => setPhrase(e.target.value)}
                    />
                    <Button
                      variant={'outline'}
                      colorPalette={themeColorScheme}
                      alignSelf={'flex-start'}
                      onClick={generateClicked}
                      disabled={generating || deriving}
                    >
                      {generating ? <Spinner size={'sm'} /> : <LuWandSparkles />}
                      {t('keyGenerator.generateSeedPhrase')}
                    </Button>
                  </Stack>
                  <Field.HelperText>{t('keyGenerator.seedPhraseHelper')}</Field.HelperText>
                </Field.Root>
                <Field.Root>
                  <Field.Label>
                    {t('keyGenerator.passphrase')}
                    <InfoTip>{t('keyGenerator.passphraseTip')}</InfoTip>
                  </Field.Label>
                  <Input
                    type="password"
                    autoComplete="off"
                    placeholder={t('keyGenerator.passphrasePlaceholder')}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                  />
                  <Field.HelperText>{t('keyGenerator.passphraseHelper')}</Field.HelperText>
                </Field.Root>
                <HStack gap={'4'} align={'start'} wrap={'wrap'}>
                  <Field.Root flex={'1'} minW={'10rem'}>
                    <Field.Label>
                      {t('keyGenerator.role')}
                      <InfoTip>{t('keyGenerator.roleTip')}</InfoTip>
                    </Field.Label>
                    <NativeSelect.Root>
                      <NativeSelect.Field value={role} onChange={(e) => selectRole(e.target.value as HiveKeyRole)}>
                        {HIVE_KEY_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </NativeSelect.Field>
                      <NativeSelect.Indicator />
                    </NativeSelect.Root>
                  </Field.Root>
                  <Field.Root flex={'0 1 10rem'} minW={'8rem'}>
                    <Field.Label>{t('keyGenerator.accountIndex')}</Field.Label>
                    <Input
                      type="number"
                      min={0}
                      max={0x7fffffff}
                      step={1}
                      fontFamily={'mono'}
                      value={accountIndex}
                      onChange={(e) => selectAccountIndex(e.target.value)}
                    />
                  </Field.Root>
                  <Field.Root flex={'0 1 10rem'} minW={'8rem'}>
                    <Field.Label>{t('keyGenerator.keyIndex')}</Field.Label>
                    <Input
                      type="number"
                      min={0}
                      max={0x7fffffff}
                      step={1}
                      fontFamily={'mono'}
                      value={keyIndex}
                      onChange={(e) => selectKeyIndex(e.target.value)}
                    />
                  </Field.Root>
                </HStack>
                <Field.Root>
                  <Field.Label>
                    {t('keyGenerator.derivationPath')}
                    <InfoTip>{t('keyGenerator.derivationPathTip')}</InfoTip>
                  </Field.Label>
                  <HStack gap={'2'} w={'100%'}>
                    <Input fontFamily={'mono'} value={path} onChange={(e) => setPath(e.target.value)} />
                    <Button variant={'outline'} colorPalette={'gray'} onClick={() => setPath(DEFAULT_DERIVATION_PATH)}>
                      {t('keyGenerator.reset')}
                    </Button>
                  </HStack>
                  <Field.HelperText>{t('keyGenerator.derivationPathHelper')}</Field.HelperText>
                </Field.Root>
                <Button colorPalette={themeColorScheme} onClick={deriveClicked} disabled={deriving || generating} alignSelf={'flex-start'}>
                  <Flex gap={'2'} align={'center'}>
                    <Spinner size={'sm'} hidden={!deriving} />
                    <Text>{t('keyGenerator.deriveKey')}</Text>
                  </Flex>
                </Button>
              </Stack>
            </Card.Body>
          </Card.Root>
          {keyPair && (
            <Card.Root>
              <Card.Header pb={'4'}>
                <Flex align={'center'} justify={'space-between'} gap={'4'} wrap={'wrap'}>
                  <HStack gap={'2'}>
                    <Heading fontSize={'xl'}>{t('keyGenerator.derivedKey')}</Heading>
                    <InfoTip>{t('keyGenerator.derivedKeyTip')}</InfoTip>
                  </HStack>
                  <Button variant={'outline'} size={'sm'} onClick={() => setShowPrivateKey((prev) => !prev)}>
                    {showPrivateKey ? t('keyGenerator.hidePrivateKey') : t('keyGenerator.showPrivateKey')}
                  </Button>
                </Flex>
              </Card.Header>
              <Card.Body pt={'0'}>
                <HStack gap={'2'} mb={'4'} wrap={'wrap'}>
                  <Badge colorPalette={themeColorScheme} textTransform={'capitalize'}>
                    {keyPair.role}
                  </Badge>
                  <Text fontSize={'sm'} color={'fg.muted'} fontFamily={'mono'}>
                    {keyPair.path}
                  </Text>
                </HStack>
                <Stack gap={'3'}>
                  <KeyValue label={t('keyGenerator.publicKey')} value={keyPair.publicKey} />
                  <KeyValue
                    label={t('keyGenerator.privateKey')}
                    value={keyPair.privateKey}
                    masked={!showPrivateKey}
                    maskedValue={t('keyGenerator.privateKeyHidden')}
                  />
                </Stack>
              </Card.Body>
            </Card.Root>
          )}
        </Stack>
      </Center>
    </>
  )
}

const KeyValue = ({ label, value, masked, maskedValue }: { label: string; value: string; masked?: boolean; maskedValue?: string }) => (
  <Box>
    <Text fontSize={'xs'} color={'fg.muted'} mb={'1'}>
      {label}
    </Text>
    <HStack gap={'2'} align={'start'}>
      <Input
        readOnly
        value={masked ? '' : value}
        placeholder={masked ? maskedValue : undefined}
        fontFamily={'mono'}
        fontSize={'sm'}
        flex={'1'}
        minW={'0'}
      />
      <CopyButton text={value} />
    </HStack>
  </Box>
)

export default KeyGenerator
