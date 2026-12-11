import { useQueryClient } from '@tanstack/react-query'
import { ReactElement, useState } from 'react'
import styled, { css } from 'styled-components'
import { Abi, getAddress, keccak256, parseEventLogs, toBytes } from 'viem'
import { useAccount, useChainId, usePublicClient, useWalletClient } from 'wagmi'

import { Button, Card, Heading, Input, Select, Typography } from '@ensdomains/thorin'

import { TermsText } from '@app/components/NameTerms'
import { getNamePolicyAddress, getSnrcAddresses } from '@app/constants/chains'
import {
  MAX_REGISTRATION_DURATION,
  MAX_SPONSORED_REGISTRATION_DURATION,
  MIN_REGISTRATION_DURATION,
} from '@app/constants/simplex'
import { parseTermsLink, useNameTerms, useTermsText } from '@app/hooks/useNameTerms'
import { Content } from '@app/layouts/Content'
import { getUnregistrableLabelsError, parseLabels } from '@app/utils/snrcLabels'
import { REASONS } from '@app/utils/snrcNamePolicy'
import { namePolicyTermsAbi, TermsKind } from '@app/utils/snrcNameTerms'
import { ONE_DAY } from '@app/utils/time'

const controllerAbi = [
  {
    inputs: [],
    name: 'owner',
    outputs: [{ type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'minCharLength',
    outputs: [{ type: 'uint8' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'nftGateEnabled',
    outputs: [{ type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: 'newMinCharLength', type: 'uint8' }],
    name: 'setMinCharLength',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [],
    name: 'disableNftGate',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const

const namePolicyAbi = [
  {
    inputs: [{ name: 'hash', type: 'bytes32' }],
    name: 'reservedNames',
    outputs: [{ type: 'uint8' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { name: 'names', type: 'string[]' },
      { name: 'reason', type: 'uint8' },
    ],
    name: 'addReservedNames',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: 'names', type: 'string[]' }],
    name: 'removeReservedNames',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      { name: 'label', type: 'string' },
      { name: 'owner', type: 'address' },
      { name: 'duration', type: 'uint256' },
    ],
    name: 'registerReserved',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: 'names', type: 'string[]' }],
    name: 'addCommunityNames',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: 'names', type: 'string[]' }],
    name: 'removeCommunityNames',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: 'link', type: 'string' }],
    name: 'setGeneralTerms',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: 'link', type: 'string' }],
    name: 'setCommunityTerms',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    anonymous: false,
    inputs: [{ indexed: false, name: 'name', type: 'string' }],
    name: 'CommunityNameSkipped',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [{ indexed: false, name: 'name', type: 'string' }],
    name: 'ReservedNameSkipped',
    type: 'event',
  },
] as const

const REASON_OPTIONS = REASONS.map((label, value) => ({ value: String(value), label })).slice(1)
const MIN_RESERVED_DAYS = MIN_REGISTRATION_DURATION / ONE_DAY
const MAX_RESERVED_DAYS = MAX_SPONSORED_REGISTRATION_DURATION / ONE_DAY
const MAX_COMMUNITY_DAYS = MAX_REGISTRATION_DURATION / ONE_DAY

const Section = styled.div(
  ({ theme }) => css`
    display: flex;
    flex-direction: column;
    gap: ${theme.space['4']};
    padding: ${theme.space['4']};
  `,
)

const Row = styled.div(
  ({ theme }) => css`
    display: flex;
    align-items: center;
    gap: ${theme.space['4']};
  `,
)

const StatusText = styled(Typography)<{ $success?: boolean }>(
  ({ theme, $success }) => css`
    color: ${$success ? theme.colors.green : theme.colors.red};
  `,
)

const Mono = styled(Typography)(
  () => css`
    font-family: monospace;
    word-break: break-all;
  `,
)

const isZeroish = (addr?: string) => !addr || /^0x0{40}$/i.test(addr)

// Badge for the live re-deployment check. `has` is whether the address has
// bytecode on the connected chain (undefined while loading).
const codeBadge = (zero: boolean, has?: boolean) => {
  if (zero) return { char: '·', color: 'grey' as const }
  if (has === undefined) return { char: '…', color: 'grey' as const }
  return has ? { char: '✓', color: 'green' as const } : { char: '✗', color: 'red' as const }
}

type OnChainTerms = { link: string; hash: string }

const TermsSettings = ({
  terms,
  testId,
  setLabel,
  onSet,
}: {
  terms?: OnChainTerms
  testId: string
  setLabel: string
  onSet: (link: string) => void
}) => {
  const chainId = useChainId()
  const { text } = useTermsText(terms?.link)
  const [newLink, setNewLink] = useState('')
  const newLinkError =
    newLink && !parseTermsLink(newLink, chainId) ? 'Not a terms link for this chain' : undefined
  return (
    <>
      <Mono fontVariant="small" data-testid={`${testId}-link`}>
        Link: {terms ? terms.link || 'not set' : 'loading...'}
      </Mono>
      <Mono fontVariant="small" data-testid={`${testId}-hash`}>
        Terms on chain: {terms?.hash || 'loading...'}
      </Mono>
      {text.data !== undefined && <TermsText data-testid={`${testId}-text`} text={text.data} />}
      <Input
        label="New link"
        data-testid={`${testId}-input`}
        value={newLink}
        onChange={(e) => setNewLink(e.target.value)}
        placeholder="https://raw.githubusercontent.com/simplex-chat/simplex-chat/…"
        description="The raw link of one file at a full commit hash on raw.githubusercontent.com or git.simplex.chat, ending #sha256= and the sha256 of the file."
        error={newLinkError}
      />
      <Button
        size="small"
        data-testid={`${testId}-set`}
        onClick={() => onSet(newLink)}
        disabled={!newLink || !!newLinkError}
      >
        {setLabel}
      </Button>
    </>
  )
}

function AdminPanel() {
  const { address } = useAccount()
  const chainId = useChainId()
  // Every address the UI uses comes from this bundle (NEXT_PUBLIC_DEPLOYMENT_ADDRESSES);
  // the wagmi/ensjs chain config is built from the same object, so it can't diverge.
  // Verifying a re-deployment is therefore a live question — is a contract actually
  // deployed at each address on the connected chain? — answered by the code check below.
  const deploymentAddresses = getSnrcAddresses(chainId)
  const controllerAddress = deploymentAddresses.ETHRegistrarController
  const namePolicyAddress = getNamePolicyAddress(chainId)
  const controller = { address: controllerAddress, abi: controllerAbi }
  const namePolicy = { address: namePolicyAddress, abi: namePolicyAbi }
  const publicClient = usePublicClient()
  const { data: walletClient } = useWalletClient()
  const queryClient = useQueryClient()

  const [ownerAddress, setOwnerAddress] = useState<string>('')
  const [minCharLen, setMinCharLen] = useState<number>(0)
  const [nftGate, setNftGate] = useState<boolean>(false)
  const [loaded, setLoaded] = useState(false)
  const [status, setStatus] = useState<string>('')
  // contract name -> has bytecode on the connected chain (absent until checked)
  const [codeStatus, setCodeStatus] = useState<Record<string, boolean>>({})

  const [newMinChar, setNewMinChar] = useState('')
  const [reserveName, setReserveName] = useState('')
  const [reserveReason, setReserveReason] = useState(String(REASONS.indexOf('Trademark')))
  const [unReserveName, setUnReserveName] = useState('')
  const [checkName, setCheckName] = useState('')
  const [checkResult, setCheckResult] = useState<string | null>(null)
  const [regLabel, setRegLabel] = useState('')
  const [regOwner, setRegOwner] = useState('')
  const [regDuration, setRegDuration] = useState(String(MIN_RESERVED_DAYS))
  const [listName, setListName] = useState('')
  const [unListName, setUnListName] = useState('')
  const [onChainTerms, setOnChainTerms] = useState<Record<TermsKind, OnChainTerms>>()
  const regDays = Number(regDuration)
  const regTerms = useNameTerms({
    name: `${regLabel}.${process.env.NEXT_PUBLIC_SIMPLEX_TLD || 'testing'}`,
  })
  const maxRegDays = regTerms.kind === 'community' ? MAX_COMMUNITY_DAYS : MAX_RESERVED_DAYS
  const isRegDurationValid =
    Number.isInteger(regDays) && regDays >= MIN_RESERVED_DAYS && regDays <= maxRegDays
  const reserveLabels = parseLabels(reserveName)
  const unReserveLabels = parseLabels(unReserveName)
  const checkNameError = getUnregistrableLabelsError(checkName ? [checkName] : [])
  const reserveNameError = getUnregistrableLabelsError(reserveLabels)
  const unReserveNameError = getUnregistrableLabelsError(unReserveLabels)
  const regLabelError = getUnregistrableLabelsError(regLabel ? [regLabel] : [])
  const listLabels = parseLabels(listName)
  const unListLabels = parseLabels(unListName)
  const listNameError = getUnregistrableLabelsError(listLabels)
  const unListNameError = getUnregistrableLabelsError(unListLabels)

  const loadState = async () => {
    if (!publicClient || !controllerAddress) return
    try {
      const [owner, minLen, gate] = await Promise.all([
        publicClient.readContract({
          address: controllerAddress as `0x${string}`,
          abi: controllerAbi,
          functionName: 'owner',
        }),
        publicClient.readContract({
          address: controllerAddress as `0x${string}`,
          abi: controllerAbi,
          functionName: 'minCharLength',
        }),
        publicClient.readContract({
          address: controllerAddress as `0x${string}`,
          abi: controllerAbi,
          functionName: 'nftGateEnabled',
        }),
      ])
      setOwnerAddress(owner as string)
      setMinCharLen(Number(minLen))
      setNftGate(gate as boolean)

      // Live re-deployment check: confirm each non-zero address actually has a
      // contract on the connected chain (catches a stale env or wrong network).
      const live = Object.entries(deploymentAddresses).filter(([, a]) => !isZeroish(String(a)))
      const codes = await Promise.all(
        live.map(([, a]) =>
          publicClient.getCode({ address: a as `0x${string}` }).catch(() => undefined),
        ),
      )
      const next: Record<string, boolean> = {}
      live.forEach(([name], i) => {
        next[name] = !!codes[i] && codes[i] !== '0x'
      })
      setCodeStatus(next)
      const termsReads = [
        'generalTermsLink',
        'generalTermsHash',
        'communityTermsLink',
        'communityTermsHash',
      ] as const
      const [generalLink, generalHash, communityLink, communityHash] = await Promise.all(
        termsReads.map((functionName) =>
          namePolicyAddress
            ? publicClient
                .readContract({ address: namePolicyAddress, abi: namePolicyTermsAbi, functionName })
                .catch(() => 'unreadable')
            : 'not deployed',
        ),
      )
      setOnChainTerms({
        general: { link: generalLink, hash: generalHash },
        community: { link: communityLink, hash: communityHash },
      })

      setLoaded(true)
      setStatus('')
    } catch (e: any) {
      setStatus(`Error loading: ${e.message}`)
    }
  }

  if (!loaded && publicClient && controllerAddress) {
    loadState()
  }

  const isOwner = address && ownerAddress && getAddress(address) === getAddress(ownerAddress)

  const execTx = async (
    contract: { address?: string; abi: Abi },
    functionName: string,
    args: any[],
  ) => {
    if (!walletClient || !contract.address) return
    try {
      setStatus(`Sending ${functionName}...`)
      const hash = await walletClient.writeContract({
        address: contract.address as `0x${string}`,
        abi: contract.abi,
        functionName: functionName as any,
        args: args as any,
      })
      setStatus(`Tx sent: ${hash.slice(0, 10)}... waiting...`)
      const receipt = await publicClient!.waitForTransactionReceipt({ hash })
      setStatus(`${functionName} confirmed`)
      await queryClient.invalidateQueries()
      await loadState()
      return receipt
    } catch (e: any) {
      setStatus(`Error: ${e.shortMessage || e.message}`)
    }
  }

  const reserveNames = async () => {
    const receipt = await execTx(namePolicy, 'addReservedNames', [
      reserveLabels,
      Number(reserveReason),
    ])
    if (!receipt) return
    const skipped = parseEventLogs({
      abi: namePolicyAbi,
      logs: receipt.logs,
      eventName: 'ReservedNameSkipped',
    }).map(({ args }) => args.name)
    if (skipped.length)
      setStatus(
        `addReservedNames confirmed; skipped (registered or in grace): ${skipped.join(', ')}`,
      )
  }

  const listCommunityNames = async () => {
    const receipt = await execTx(namePolicy, 'addCommunityNames', [listLabels])
    if (!receipt) return
    const skipped = parseEventLogs({
      abi: namePolicyAbi,
      logs: receipt.logs,
      eventName: 'CommunityNameSkipped',
    }).map(({ args }) => args.name)
    if (skipped.length)
      setStatus(
        `addCommunityNames confirmed; skipped (registered or in grace): ${skipped.join(', ')}`,
      )
  }

  const checkReserved = async () => {
    if (!publicClient || !namePolicyAddress || !checkName) return
    try {
      const result = await publicClient.readContract({
        address: namePolicyAddress,
        abi: namePolicyAbi,
        functionName: 'reservedNames',
        args: [keccak256(toBytes(checkName))],
      })
      setCheckResult(result ? `RESERVED (${REASONS[result] ?? result})` : 'NOT RESERVED')
    } catch (e: any) {
      setCheckResult(`Error: ${e.message}`)
    }
  }

  if (!controllerAddress) {
    return (
      <Card>
        <Typography>
          No controller address configured. Set NEXT_PUBLIC_DEPLOYMENT_ADDRESSES.
        </Typography>
      </Card>
    )
  }

  return (
    <>
      <Heading>SimpleX Namespace Admin</Heading>

      <Card>
        <Section>
          <Typography fontVariant="largeBold">Controller State</Typography>
          <Typography>Controller: {controllerAddress}</Typography>
          <Typography>Owner: {ownerAddress || 'loading...'}</Typography>
          <Typography>Min char length: {minCharLen}</Typography>
          <Typography>NFT gate: {nftGate ? 'ENABLED' : 'DISABLED'}</Typography>
          <Typography>Connected: {address || 'not connected'}</Typography>
          <Typography fontVariant="small" color={isOwner ? 'green' : 'red'}>
            {isOwner ? 'You are the owner' : 'You are NOT the owner'}
          </Typography>
        </Section>
      </Card>

      <Card>
        <Section>
          <Typography fontVariant="largeBold">Contracts in use</Typography>
          <Typography fontVariant="small">
            From NEXT_PUBLIC_DEPLOYMENT_ADDRESSES (chainId {chainId}). ✓ = deployed at this address
            on the connected chain, ✗ = no code (stale env or wrong network), · = intentional zero
            address.
          </Typography>
          {Object.entries(deploymentAddresses).map(([name, addr]) => {
            const zero = isZeroish(String(addr))
            const badge = codeBadge(zero, codeStatus[name])
            return (
              <Row key={name}>
                <Typography color={badge.color}>{badge.char}</Typography>
                <Mono fontVariant="small" color={zero ? 'grey' : 'text'}>
                  {name}: {String(addr)}
                </Mono>
              </Row>
            )
          })}
        </Section>
      </Card>

      <Card>
        <Section>
          <Typography fontVariant="largeBold">Check Reserved Name</Typography>
          <Row>
            <Input
              label="Check name"
              value={checkName}
              onChange={(e) => setCheckName(e.target.value)}
              placeholder="simplex"
              error={checkNameError}
            />
            <Button size="small" onClick={checkReserved} disabled={!checkName || !!checkNameError}>
              Check
            </Button>
            {checkResult && (
              <StatusText $success={checkResult === 'NOT RESERVED'}>{checkResult}</StatusText>
            )}
          </Row>
        </Section>
      </Card>

      {isOwner && (
        <>
          <Card>
            <Section>
              <Typography fontVariant="largeBold">Min Character Length</Typography>
              <Typography fontVariant="small">
                Current: {minCharLen}. Can only decrease (6→5→4→3).
              </Typography>
              <Row>
                <Input
                  label="New minimum"
                  data-testid="admin-new-min-char-input"
                  value={newMinChar}
                  onChange={(e) => setNewMinChar(e.target.value)}
                  placeholder={String(minCharLen - 1)}
                />
                <Button
                  size="small"
                  data-testid="admin-set-min-char-button"
                  onClick={() => execTx(controller, 'setMinCharLength', [Number(newMinChar)])}
                  disabled={!newMinChar}
                >
                  Set
                </Button>
              </Row>
            </Section>
          </Card>

          {nftGate && (
            <Card>
              <Section>
                <Typography fontVariant="largeBold">NFT Gate</Typography>
                <Typography fontVariant="small">
                  Currently enabled. Disabling is permanent (one-way).
                </Typography>
                <Button
                  size="small"
                  colorStyle="redSecondary"
                  onClick={() => execTx(controller, 'disableNftGate', [])}
                >
                  Disable NFT Gate
                </Button>
              </Section>
            </Card>
          )}

          <Card>
            <Section>
              <Typography fontVariant="largeBold">Reserved Names</Typography>
              <Input
                label="Reserve name(s)"
                value={reserveName}
                onChange={(e) => setReserveName(e.target.value)}
                placeholder="one name per line — submitted in a single tx"
                description="Newline or comma separated, up to 200 per tx. Skips registered non-community names."
                error={reserveNameError}
              />
              <Select
                label="Reason"
                size="small"
                value={reserveReason}
                onChange={(e) => setReserveReason(e.target.value)}
                options={REASON_OPTIONS}
                id="reserve-reason"
              />
              <Button
                size="small"
                onClick={reserveNames}
                disabled={!reserveLabels.length || !!reserveNameError}
              >
                Reserve
              </Button>
              <Row>
                <Input
                  label="Unreserve name(s)"
                  value={unReserveName}
                  onChange={(e) => setUnReserveName(e.target.value)}
                  placeholder="one name per line — submitted in a single tx"
                  description="Newline or comma separated."
                  error={unReserveNameError}
                />
                <Button
                  size="small"
                  onClick={() => execTx(namePolicy, 'removeReservedNames', [unReserveLabels])}
                  disabled={!unReserveLabels.length || !!unReserveNameError}
                >
                  Unreserve
                </Button>
              </Row>
            </Section>
          </Card>

          <Card>
            <Section>
              <Typography fontVariant="largeBold">General Terms</Typography>
              <Typography fontVariant="small">
                A name that is not listed can be registered, renewed or moved to a wallet only if that
                wallet accepts the current general terms.
              </Typography>
              <TermsSettings
                terms={onChainTerms?.general}
                testId="admin-general-terms"
                setLabel="Set general terms"
                onSet={(link) => execTx(namePolicy, 'setGeneralTerms', [link])}
              />
            </Section>
          </Card>

          <Card>
            <Section>
              <Typography fontVariant="largeBold">Community Names</Typography>
              <Typography fontVariant="small">
                A listed name can be registered, renewed or moved to a wallet only if that wallet accepts the
                current community terms. Names that are registered or in grace are skipped.
              </Typography>
              <Row>
                <Input
                  label="List name(s)"
                  value={listName}
                  onChange={(e) => setListName(e.target.value)}
                  placeholder="one name per line — submitted in a single tx"
                  description="Newline or comma separated."
                  error={listNameError}
                />
                <Button
                  size="small"
                  data-testid="admin-list-community"
                  onClick={listCommunityNames}
                  disabled={!listLabels.length || !!listNameError}
                >
                  List
                </Button>
              </Row>
              <Row>
                <Input
                  label="Unlist name(s)"
                  value={unListName}
                  onChange={(e) => setUnListName(e.target.value)}
                  placeholder="one name per line — submitted in a single tx"
                  description="Newline or comma separated."
                  error={unListNameError}
                />
                <Button
                  size="small"
                  onClick={() => execTx(namePolicy, 'removeCommunityNames', [unListLabels])}
                  disabled={!unListLabels.length || !!unListNameError}
                >
                  Unlist
                </Button>
              </Row>
              <TermsSettings
                terms={onChainTerms?.community}
                testId="admin-community-terms"
                setLabel="Set community terms"
                onSet={(link) => execTx(namePolicy, 'setCommunityTerms', [link])}
              />
            </Section>
          </Card>

          <Card>
            <Section>
              <Typography fontVariant="largeBold">Register Reserved Name</Typography>
              <Typography fontVariant="small">
                Assign a reserved name to an address (bypasses gates and pricing).
              </Typography>
              <Input
                label="Label"
                value={regLabel}
                onChange={(e) => setRegLabel(e.target.value)}
                placeholder="simplex"
                error={regLabelError}
              />
              <Input
                label="Register to"
                value={regOwner}
                onChange={(e) => setRegOwner(e.target.value)}
                placeholder="0x..."
              />
              <Input
                label="Duration (days)"
                value={regDuration}
                onChange={(e) => setRegDuration(e.target.value)}
                placeholder={String(MIN_RESERVED_DAYS)}
                description={`${MIN_RESERVED_DAYS}–${maxRegDays} days`}
                error={regDuration && !isRegDurationValid ? 'Out of range' : undefined}
              />
              <Button
                size="small"
                onClick={() =>
                  execTx(namePolicy, 'registerReserved', [
                    regLabel,
                    regOwner,
                    BigInt(Number(regDuration) * 86400),
                  ])
                }
                disabled={!regLabel || !!regLabelError || !regOwner || !isRegDurationValid}
              >
                Register
              </Button>
            </Section>
          </Card>
        </>
      )}

      {status && (
        <Card>
          <Typography fontVariant="small">{status}</Typography>
        </Card>
      )}
    </>
  )
}

export default function Page() {
  return <AdminPanel />
}

Page.getLayout = function getLayout(page: ReactElement) {
  return (
    <Content title="Admin" hideHeading singleColumnContent>
      {{
        trailing: page,
      }}
    </Content>
  )
}
