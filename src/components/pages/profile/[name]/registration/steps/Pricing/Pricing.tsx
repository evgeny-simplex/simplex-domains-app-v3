import { Dispatch, SetStateAction, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePreviousDistinct } from 'react-use'
import styled, { css } from 'styled-components'
import { match, P } from 'ts-pattern'
import type { Address } from 'viem'
import { useAccountEffect, useBalance } from 'wagmi'
import { GetBalanceData } from 'wagmi/query'

import {
  Box,
  Button,
  Field,
  Heading,
  Helper,
  RadioButton,
  RadioButtonGroup,
  Toggle,
  Typography,
} from '@ensdomains/thorin'

import MoonpayLogo from '@app/assets/MoonpayLogo.svg'
import MobileFullWidth from '@app/components/@atoms/MobileFullWidth'
import { RegistrationTimeComparisonBanner } from '@app/components/@atoms/RegistrationTimeComparisonBanner/RegistrationTimeComparisonBanner'
import { Spacer } from '@app/components/@atoms/Spacer'
import { ConnectButton } from '@app/components/@molecules/ConnectButton/ConnectButton'
import { DateSelection } from '@app/components/@molecules/DateSelection/DateSelection'
import { Card } from '@app/components/Card'
import { DeclarationCheck, NameTerms } from '@app/components/NameTerms'
import { SocialProfileButton } from '@app/components/pages/profile/ProfileButton'
import { SimplexInfoPanel } from '@app/components/SimplexInfoPanel'
import { ProfileRecord } from '@app/constants/profileRecordOptions'
import {
  MAX_REGISTRATION_DURATION,
  MAX_SPONSORED_REGISTRATION_DURATION,
  MIN_REGISTRATION_DURATION,
  SANCTIONS_DECLARATION_VERSION,
} from '@app/constants/simplex'
import { useAccountSafely } from '@app/hooks/account/useAccountSafely'
import { useContractAddress } from '@app/hooks/chain/useContractAddress'
import { useEstimateFullRegistration } from '@app/hooks/gasEstimation/useEstimateRegistration'
import { useControllerLimits } from '@app/hooks/useControllerLimits'
import { useEthPrice } from '@app/hooks/useEthPrice'
import { useNameCheck } from '@app/hooks/useNameCheck'
import { useNameTerms } from '@app/hooks/useNameTerms'
import { useNftGateStatus } from '@app/hooks/useNftGateStatus'
import { useRegistrarAllowance } from '@app/hooks/useRegistrarAllowance'
import { useReservedStatus } from '@app/hooks/useReservedStatus'
import { useTermsAcceptance } from '@app/hooks/useTermsAcceptance'
import { useBreakpoint } from '@app/utils/BreakpointProvider'
import { Terms } from '@app/utils/snrcNameTerms'

import AllowanceInvoice from '../../AllowanceInvoice'
import AllowanceTooLowButton from '../../AllowanceTooLowButton'
import FullInvoice from '../../FullInvoice'
import {
  MoonpayTransactionStatus,
  PaymentMethod,
  RegistrationReducerDataItem,
  RegistrationStepData,
} from '../../types'
import { useMoonpayRegistration } from '../../useMoonpayRegistration'
import TemporaryPremium from './TemporaryPremium'

const StyledCard = styled(Card)(
  ({ theme }) => css`
    max-width: 780px;
    margin: 0 auto;
    flex-direction: column;
    gap: ${theme.space['4']};
    padding: ${theme.space['4']};

    @media (min-width: ${theme.breakpoints.sm}px) {
      padding: ${theme.space['6']} ${theme.space['18']};
      gap: ${theme.space['6']};
    }
  `,
)

const OutlinedContainer = styled.div(
  ({ theme }) => css`
    width: ${theme.space.full};
    display: grid;
    align-items: center;
    grid-template-areas: 'title checkbox' 'description description';
    gap: ${theme.space['2']};

    padding: ${theme.space['4']};
    border-radius: ${theme.radii.large};
    background: ${theme.colors.backgroundSecondary};

    @media (min-width: ${theme.breakpoints.sm}px) {
      grid-template-areas: 'title checkbox' 'description checkbox';
    }
  `,
)

const StyledHeading = styled(Heading)(
  () => css`
    width: 100%;
    word-break: break-all;

    @supports (overflow-wrap: anywhere) {
      overflow-wrap: anywhere;
      word-break: normal;
    }
  `,
)

const gridAreaStyle = ({ $name }: { $name: string }) => css`
  grid-area: ${$name};
`

const moonpayInfoItems = Array.from({ length: 2 }, (_, i) => `steps.info.moonpayItems.${i}`)

const RadioButtonContainer = styled.div(
  ({ theme }) => css`
    padding: ${theme.space['4']};
    &:last-child {
      border-top: 1px solid ${theme.colors.border};
    }
  `,
)

const StyledTitle = styled(Typography)`
  margin-left: 15px;
`

const RadioLabel = styled(Typography)(
  ({ theme }) => css`
    margin-right: 10px;
    color: ${theme.colors.text};
  `,
)

const MoonpayContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  color: var(--thrn-color-text);
`

const InfoItem = styled.div(
  ({ theme }) => css`
    width: 100%;

    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: ${theme.space['4']};

    padding: ${theme.space['4']};
    border: 1px solid ${theme.colors.border};
    border-radius: ${theme.radii.large};
    text-align: center;

    & > div:first-of-type {
      width: ${theme.space['10']};
      height: ${theme.space['10']};
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: ${theme.fontSizes.extraLarge};
      font-weight: ${theme.fontWeights.bold};
      color: ${theme.colors.backgroundPrimary};
      background: ${theme.colors.accentPrimary};
      border-radius: ${theme.radii.full};
    }

    & > div:last-of-type {
      flex-grow: 1;
      display: flex;
      align-items: center;
      justify-content: center;
    }
  `,
)

const CheckboxWrapper = styled.div(
  () => css`
    width: 100%;
  `,
  gridAreaStyle,
)

const OutlinedContainerDescription = styled(Typography)(gridAreaStyle)

const OutlinedContainerTitle = styled(Typography)(
  ({ theme }) => css`
    font-size: ${theme.fontSizes.large};
    font-weight: ${theme.fontWeights.bold};
    white-space: nowrap;
  `,
  gridAreaStyle,
)

// SNRC: primary names (reverse records) are unsupported — the deployment has no
// DefaultReverseRegistrar and the controller reverts on a reverse record. The
// "set as primary name" toggle is disabled (kept, not deleted, for easy re-enable).
const SHOW_PRIMARY_NAME = false

const EthInnerCheckbox = ({
  address,
  hasPrimaryName,
  reverseRecord,
  setReverseRecord,
  started,
}: {
  address: string
  hasPrimaryName: boolean
  reverseRecord: boolean
  setReverseRecord: (val: boolean) => void
  started: boolean
}) => {
  const { t } = useTranslation('register')
  const breakpoints = useBreakpoint()

  useEffect(() => {
    if (!started) {
      setReverseRecord(!hasPrimaryName)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setReverseRecord])

  return (
    <CheckboxWrapper $name="checkbox">
      <Field hideLabel label={t('steps.pricing.primaryName')} inline reverse disabled={!address}>
        {(ids) => (
          <Toggle
            {...ids?.content}
            disabled={!address}
            size={breakpoints.sm ? 'large' : 'medium'}
            checked={reverseRecord}
            onChange={(e) => {
              e.stopPropagation()
              setReverseRecord(e.target.checked)
            }}
            data-testid="primary-name-toggle"
          />
        )}
      </Field>
    </CheckboxWrapper>
  )
}

const PaymentChoice = ({
  paymentMethodChoice,
  setPaymentMethodChoice,
  hasEnoughEth,
  hasPendingMoonpayTransaction,
  hasFailedMoonpayTransaction,
  address,
  hasPrimaryName,
  reverseRecord,
  setReverseRecord,
  started,
}: {
  paymentMethodChoice: PaymentMethod
  setPaymentMethodChoice: Dispatch<SetStateAction<PaymentMethod>>
  hasEnoughEth: boolean
  hasPendingMoonpayTransaction: boolean
  hasFailedMoonpayTransaction: boolean
  address: string
  hasPrimaryName: boolean
  reverseRecord: boolean
  setReverseRecord: (reverseRecord: boolean) => void
  started: boolean
}) => {
  const { t } = useTranslation('register')

  return (
    <Box width="full">
      <StyledTitle color="grey" weight="bold">
        {t('steps.info.paymentMethod')}
      </StyledTitle>
      <Spacer $height="2" />
      <RadioButtonGroup
        borderWidth="1x"
        borderColor="border"
        borderStyle="solid"
        borderRadius="large"
        gap="0"
        value={paymentMethodChoice}
      >
        <RadioButtonContainer>
          <RadioButton
            data-testid="payment-choice-ethereum"
            label={<RadioLabel>{t('steps.info.ethereum')}</RadioLabel>}
            name="RadioButtonGroup"
            value={PaymentMethod.ethereum}
            disabled={hasPendingMoonpayTransaction}
            defaultChecked={paymentMethodChoice === PaymentMethod.ethereum || undefined}
            onChange={(e) => setPaymentMethodChoice(e.currentTarget.value as PaymentMethod)}
          />
          {paymentMethodChoice === PaymentMethod.ethereum && !hasEnoughEth && (
            <>
              <Spacer $height="4" />
              <Helper alert="warning" alignment="horizontal">
                {t('steps.info.notEnoughEth')}
              </Helper>
              <Spacer $height="2" />
            </>
          )}
          {SHOW_PRIMARY_NAME && paymentMethodChoice === PaymentMethod.ethereum && hasEnoughEth && (
            <>
              <Spacer $height="4" />
              <OutlinedContainer>
                <OutlinedContainerTitle $name="title">
                  {t('steps.pricing.primaryName')}
                </OutlinedContainerTitle>
                <EthInnerCheckbox
                  {...{ address, hasPrimaryName, reverseRecord, setReverseRecord, started }}
                />
                <OutlinedContainerDescription $name="description">
                  {t('steps.pricing.primaryNameMessage')}
                </OutlinedContainerDescription>
              </OutlinedContainer>
              <Spacer $height="2" />
            </>
          )}
        </RadioButtonContainer>
        <RadioButtonContainer>
          <RadioButton
            label={
              <Box display="flex" flexWrap="wrap">
                <RadioLabel>{t('steps.info.creditOrDebit')}</RadioLabel>
                <Typography color="grey" weight="light">
                  ({t('steps.info.additionalFee')})
                </Typography>
              </Box>
            }
            name="RadioButtonGroup"
            value={PaymentMethod.moonpay}
            onChange={(e) => setPaymentMethodChoice(e.currentTarget.value as PaymentMethod)}
            defaultChecked={paymentMethodChoice === PaymentMethod.moonpay || undefined}
          />
          {paymentMethodChoice === PaymentMethod.moonpay && (
            <>
              <Spacer $height="4" />
              <Box
                display="flex"
                flexDirection={{
                  base: 'row',
                  sm: 'column',
                }}
                alignItems={{
                  base: 'center',
                  sm: 'stretch',
                }}
                justifyContent="flex-start"
                gap="4"
              >
                {moonpayInfoItems.map((item, idx) => (
                  <InfoItem key={item}>
                    <Typography>{idx + 1}</Typography>
                    <Typography>{t(item)}</Typography>
                  </InfoItem>
                ))}
              </Box>
              <Spacer $height="4" />
              {hasFailedMoonpayTransaction && (
                <Helper alert="error">{t('steps.info.failedMoonpayTransaction')}</Helper>
              )}
              <Spacer $height="4" />
              <MoonpayContainer>
                {t('steps.info.poweredBy')}
                <MoonpayLogo />
              </MoonpayContainer>
            </>
          )}
        </RadioButtonContainer>
      </RadioButtonGroup>
    </Box>
  )
}

export type ActionButtonProps = {
  address?: Address
  hasPendingMoonpayTransaction: boolean
  hasFailedMoonpayTransaction: boolean
  paymentMethodChoice: PaymentMethod | ''
  reverseRecord: boolean
  callback: (props: RegistrationStepData['pricing']) => void
  initiateMoonpayRegistrationMutation: ReturnType<
    typeof useMoonpayRegistration
  >['initiateMoonpayRegistrationMutation']
  seconds: number
  balance: GetBalanceData | undefined
  totalRequiredBalance?: bigint
  estimatedTotal?: bigint
  ethPrice?: bigint
  durationType: 'date' | 'years'
  terms?: Terms
  declaration?: number
  autoNext?: boolean
}

const AutoNextButton = ({ onNext }: { onNext: () => void }) => {
  const { t } = useTranslation('register')
  const called = useRef(false)

  useEffect(() => {
    if (called.current) return
    called.current = true
    onNext()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Button data-testid="next-button" disabled loading>
      {t('action.next', { ns: 'common' })}
    </Button>
  )
}

export const ActionButton = (props: ActionButtonProps) => {
  const { t } = useTranslation('register')

  return match(props)
    .with({ address: P.nullish }, () => <ConnectButton large />)
    .with({ hasPendingMoonpayTransaction: true }, () => (
      <Button data-testid="next-button" disabled loading>
        {t('steps.info.processing')}
      </Button>
    ))
    .with({ hasFailedMoonpayTransaction: true, paymentMethodChoice: PaymentMethod.moonpay }, () => (
      <Button data-testid="next-button" disabled loading>
        {t('steps.info.processing')}
      </Button>
    ))
    .with(
      { paymentMethodChoice: PaymentMethod.moonpay },
      ({
        initiateMoonpayRegistrationMutation,
        reverseRecord,
        seconds,
        paymentMethodChoice,
        estimatedTotal,
        ethPrice,
        durationType,
        callback,
      }) => (
        <Button
          loading={initiateMoonpayRegistrationMutation.isPending}
          data-testid="next-button"
          onClick={() =>
            callback({
              reverseRecord,
              seconds,
              paymentMethodChoice,
              estimatedTotal,
              ethPrice,
              durationType,
            })
          }
          disabled={!paymentMethodChoice || initiateMoonpayRegistrationMutation.isPending}
        >
          {t('action.next', { ns: 'common' })}
        </Button>
      ),
    )
    .with(
      P.when(
        (_props) =>
          typeof _props.balance?.value !== 'bigint' ||
          !_props.totalRequiredBalance ||
          !_props.ethPrice,
      ),
      () => (
        <Button data-testid="next-button" disabled loading>
          {t('action.next', { ns: 'common' })}
        </Button>
      ),
    )
    .with(
      P.when(
        (_props) =>
          _props.totalRequiredBalance &&
          typeof _props.balance?.value === 'bigint' &&
          _props.balance.value < _props.totalRequiredBalance &&
          _props.paymentMethodChoice === PaymentMethod.ethereum,
      ),
      () => (
        <Button data-testid="next-button" disabled>
          {t('steps.pricing.insufficientBalance')}
        </Button>
      ),
    )
    .otherwise(
      ({
        reverseRecord,
        seconds,
        paymentMethodChoice,
        estimatedTotal,
        ethPrice,
        durationType,
        terms,
        declaration,
        callback,
        autoNext,
      }) => {
        const onNext = () =>
          callback({
            reverseRecord,
            seconds,
            paymentMethodChoice,
            estimatedTotal,
            ethPrice,
            durationType,
            terms,
            declaration,
          })
        return autoNext && paymentMethodChoice ? (
          <AutoNextButton onNext={onNext} />
        ) : (
          <Button data-testid="next-button" onClick={onNext} disabled={!paymentMethodChoice}>
            {t('action.next', { ns: 'common' })}
          </Button>
        )
      },
    )
}

const OwnerChoice = ({
  temporaryOwners,
  temporaryOwner,
  setTemporaryOwner,
}: {
  temporaryOwners: readonly Address[]
  temporaryOwner?: Address
  setTemporaryOwner: (owner?: Address) => void
}) => {
  const { t } = useTranslation('register')

  if (!temporaryOwners.length)
    return <Typography color="grey">{t('steps.pricing.temporaryOwnerHint')}</Typography>
  return (
    <Box width="full">
      <StyledTitle color="grey" weight="bold">
        {t('steps.pricing.owner')}
      </StyledTitle>
      <Spacer $height="2" />
      <RadioButtonGroup
        value={temporaryOwner ?? 'self'}
        onChange={(e) =>
          setTemporaryOwner(temporaryOwners.find((account) => account === e.target.value))
        }
      >
        {['self', ...temporaryOwners].map((account) => (
          <RadioButton
            key={account}
            data-testid={`owner-${account}`}
            label={
              <RadioLabel>
                {account === 'self' ? t('steps.pricing.thisAccount') : account}
              </RadioLabel>
            }
            name="owner"
            value={account}
          />
        ))}
      </RadioButtonGroup>
    </Box>
  )
}

const AllowanceButton = ({
  covers,
  paysGas,
  onClick,
}: {
  covers?: boolean
  paysGas?: boolean
  onClick: () => void
}) => {
  const { t } = useTranslation('register')

  if (covers === undefined || paysGas === undefined)
    return (
      <Button data-testid="next-button" disabled loading>
        {t('steps.pricing.registerWithAllowance')}
      </Button>
    )
  if (!covers) return <AllowanceTooLowButton />
  if (!paysGas)
    return (
      <Button data-testid="next-button" disabled>
        {t('steps.pricing.insufficientBalance')}
      </Button>
    )
  return (
    <Button data-testid="next-button" onClick={onClick}>
      {t('steps.pricing.registerWithAllowance')}
    </Button>
  )
}

export type PricingProps = {
  name: string
  gracePeriodEndDate: Date | undefined
  beautifiedName: string

  resolverExists: boolean | undefined
  callback: (props: RegistrationStepData['pricing']) => void
  isPrimaryLoading: boolean
  hasPrimaryName: boolean
  registrationData: RegistrationReducerDataItem
  moonpayTransactionStatus?: MoonpayTransactionStatus
  initiateMoonpayRegistrationMutation: ReturnType<
    typeof useMoonpayRegistration
  >['initiateMoonpayRegistrationMutation']
  linkRecords?: ProfileRecord[]
}

const minSeconds = MIN_REGISTRATION_DURATION
const hideTimeComparison = true

const Pricing = ({
  name,
  gracePeriodEndDate,
  beautifiedName,
  callback,
  isPrimaryLoading,
  hasPrimaryName,
  registrationData,
  resolverExists,
  moonpayTransactionStatus,
  initiateMoonpayRegistrationMutation,
  linkRecords,
}: PricingProps) => {
  const { t } = useTranslation('register')

  const { address, addresses } = useAccountSafely()
  const [hasConnected, setHasConnected] = useState(false)
  useAccountEffect({ onConnect: ({ isReconnected }) => setHasConnected(!isReconnected) })
  const { data: balance } = useBalance({ address })
  const resolverAddress = useContractAddress({ contract: 'ensPublicResolver' })
  const { data: ethPrice } = useEthPrice()
  const { required: nftRequired, hasNft, loaded: nftLoaded } = useNftGateStatus({ address })
  const blockedByNftGate = nftRequired && hasNft === false
  const { isReserved, loaded: reservedLoaded } = useReservedStatus({ name })
  const terms = useNameTerms({ name })
  const acceptance = useTermsAcceptance(terms, registrationData.terms)
  const { minCharLength, publicSalesOpen } = useControllerLimits()
  const labelLen = name ? name.split('.')[0].length : 0
  // minCharLength is only enforced on top-level register(); subname creation
  // bypasses the controller, so the UI gate must too.
  const isSubname = !!name && name.split('.').length > 2
  const isTooShort = !!minCharLength && !isSubname && labelLen > 0 && labelLen < minCharLength

  const { credit: storedCredit } = registrationData
  const [seconds, setSeconds] = useState(storedCredit ? registrationData.seconds : minSeconds)
  const [durationType, setDurationType] = useState<'date' | 'years'>(
    storedCredit ? registrationData.durationType : 'years',
  )
  const {
    status: allowanceStatus,
    allowance,
    price: allowancePrice,
    covers,
    refetch: refetchAllowance,
  } = useRegistrarAllowance({ name, seconds })
  const temporaryOwners = addresses?.filter((connected) => connected !== address) ?? []
  const [chosenOwner, setChosenOwner] = useState(storedCredit?.owner)
  const temporaryOwner = temporaryOwners.find((account) => account === chosenOwner)
  const owner = temporaryOwner ?? address
  const credit =
    allowanceStatus === 'allowance' && owner
      ? storedCredit?.owner === owner
        ? storedCredit
        : { owner }
      : undefined
  const [declared, setDeclared] = useState(
    registrationData.declaration === SANCTIONS_DECLARATION_VERSION,
  )
  const declaration = declared ? SANCTIONS_DECLARATION_VERSION : undefined
  const nameCheck = useNameCheck({
    name,
    owner: credit?.owner ?? address,
    declaration,
    enabled:
      !!address &&
      !registrationData.started &&
      !isReserved &&
      !isTooShort &&
      (!blockedByNftGate || !!credit) &&
      (publicSalesOpen !== false || !!credit) &&
      (!terms.required || !!acceptance.acceptedTerms),
  })
  const sponsoredHorizon =
    terms.kind === 'community' ? MAX_REGISTRATION_DURATION : MAX_SPONSORED_REGISTRATION_DURATION

  const [reverseRecord, setReverseRecord] = useState(() =>
    registrationData.started ? registrationData.reverseRecord : !hasPrimaryName,
  )

  const hasPendingMoonpayTransaction = moonpayTransactionStatus === 'pending'
  const hasFailedMoonpayTransaction = moonpayTransactionStatus === 'failed'

  // Moonpay is not offered on any SNRC TLD — hide the credit-card /
  // Moonpay payment option entirely and pin payment-method state to
  // ethereum so the Next button isn't trapped in moonpay-default while
  // balance loads.
  const hideMoonpay = true

  const [paymentMethodChoice, setPaymentMethodChoice] = useState<PaymentMethod>(
    hideMoonpay
      ? PaymentMethod.ethereum
      : hasPendingMoonpayTransaction || !balance?.value
        ? PaymentMethod.moonpay
        : PaymentMethod.ethereum,
  )

  // Keep radio button choice up to date. The credit-card path
  // is hidden entirely, so pin to ethereum — otherwise the default `moonpay`
  // (chosen while balance is still loading) leaves the Next button disabled.
  useEffect(() => {
    setPaymentMethodChoice(
      hideMoonpay
        ? PaymentMethod.ethereum
        : hasPendingMoonpayTransaction || hasFailedMoonpayTransaction || !balance?.value
          ? PaymentMethod.moonpay
          : PaymentMethod.ethereum,
    )
  }, [balance, hasFailedMoonpayTransaction, hasPendingMoonpayTransaction, hideMoonpay, setPaymentMethodChoice])

  const fullEstimate = useEstimateFullRegistration({
    name,
    registrationData: {
      ...registrationData,
      reverseRecord: SHOW_PRIMARY_NAME && reverseRecord,
      seconds,
      records: [{ key: 'ETH', value: resolverAddress, type: 'addr', group: 'address' }],
      clearRecords: resolverExists,
      resolverAddress,
      terms: terms.kind && terms.hash && { kind: terms.kind, hash: terms.hash },
      credit,
    },
  })

  const { hasPremium, premiumFee, gasPrice, yearlyFee, totalDurationBasedFee, estimatedGasFee } =
    fullEstimate
  // Note: distinguish "fee estimate hasn't returned yet" (undefined) from
  // "the fee genuinely is zero" (0n, on the free .testing oracle). The
  // ternary used to gate on `totalDurationBasedFee` itself, which collapsed
  // free pricing to "loading" forever and left the Next button disabled.
  // `totalDurationBasedFee` is always bigint (`useEstimateRegistration`
  // coerces undefined → 0n), so we can't distinguish "still loading" from
  // "free pricing" by the value alone. The downstream ActionButton matcher
  // treats `!totalRequiredBalance` as "still loading" and disables Next —
  // which traps free .testing names because both price AND gas estimate
  // can resolve to 0n (Hardhat doesn't support state-override-based
  // eth_estimateGas, so the gas hook can stay at 0n). Floor at 1n so the
  // matcher recognises the value as "loaded" and enables the button; the
  // user only pays actual gas.
  const durationRequiredBalance = (totalDurationBasedFee * 110n) / 100n
  const totalRequiredBalance =
    (durationRequiredBalance + (premiumFee || 0n) + (estimatedGasFee || 0n)) || 1n
  const estimatedTotal =
    (totalDurationBasedFee || 0n) + (premiumFee || 0n) + (estimatedGasFee || 0n)

  const previousYearlyFee = usePreviousDistinct(yearlyFee) || 0n

  const unsafeDisplayYearlyFee = yearlyFee === 0n ? previousYearlyFee : yearlyFee

  const showPaymentChoice = !isPrimaryLoading && address && !hideMoonpay

  const previousEstimatedGasFee = usePreviousDistinct(estimatedGasFee) || 0n

  const unsafeDisplayEstimatedGasFee =
    estimatedGasFee === 0n ? previousEstimatedGasFee : estimatedGasFee

  if (allowanceStatus === 'loading')
    return (
      <StyledCard>
        <StyledHeading>{t('heading', { name: beautifiedName })}</StyledHeading>
        <Button data-testid="next-button" disabled loading>
          {t('action.next', { ns: 'common' })}
        </Button>
      </StyledCard>
    )

  if (allowanceStatus === 'error')
    return (
      <StyledCard>
        <StyledHeading>{t('heading', { name: beautifiedName })}</StyledHeading>
        <Helper alert="error" alignment="horizontal" data-testid="allowance-read-failed">
          <Typography>{t('errors.networkError.title', { ns: 'common' })}</Typography>
          <Button size="small" colorStyle="accentSecondary" onClick={() => refetchAllowance()}>
            {t('action.tryAgain', { ns: 'common' })}
          </Button>
        </Helper>
      </StyledCard>
    )

  if (publicSalesOpen === false && !credit)
    return (
      <StyledCard>
        <StyledHeading>{t('heading', { name: beautifiedName })}</StyledHeading>
        <Helper alert="warning" alignment="horizontal" data-testid="public-sales-closed">
          <div>
            <Typography weight="bold">Public sales are not open yet</Typography>
            <Typography>Names can&apos;t be registered here until public sales open.</Typography>
          </div>
        </Helper>
      </StyledCard>
    )

  return (
    <StyledCard>
      <StyledHeading>{t('heading', { name: beautifiedName })}</StyledHeading>
      <SimplexInfoPanel name={name} address={address} nftGated={!credit} />
      {linkRecords?.map(({ key, value }) => (
        <SocialProfileButton key={key} iconKey={key} normalisedKey={key} value={value!} />
      ))}
      {terms.required && <NameTerms terms={terms} acceptance={acceptance} />}
      <DeclarationCheck declared={declared} setDeclared={setDeclared} />
      <DateSelection
        {...{ seconds, setSeconds, minSeconds, durationType }}
        maxSeconds={credit ? sponsoredHorizon : minSeconds}
        onChangeDurationType={setDurationType}
      />
      {credit ? (
        <>
          <AllowanceInvoice
            seconds={seconds}
            allowance={allowance}
            price={allowancePrice}
            estimatedGasFee={fullEstimate.estimatedGasLoading ? undefined : estimatedGasFee}
          />
          <OwnerChoice
            temporaryOwners={temporaryOwners}
            temporaryOwner={temporaryOwner}
            setTemporaryOwner={setChosenOwner}
          />
        </>
      ) : (
        <FullInvoice {...fullEstimate} />
      )}
      {hasPremium && gracePeriodEndDate ? (
        <TemporaryPremium startDate={gracePeriodEndDate} name={name} />
      ) : (
        !hideTimeComparison &&
        !!unsafeDisplayYearlyFee &&
        !!unsafeDisplayEstimatedGasFee &&
        !!gasPrice && (
          <RegistrationTimeComparisonBanner
            yearlyFee={unsafeDisplayYearlyFee}
            transactionFee={unsafeDisplayEstimatedGasFee}
            message={t('steps.pricing.multipleYearsMessage')}
          />
        )
      )}
      {showPaymentChoice && (
        <PaymentChoice
          {...{
            paymentMethodChoice,
            setPaymentMethodChoice,
            hasEnoughEth: true,
            hasPendingMoonpayTransaction,
            hasFailedMoonpayTransaction,
            hasPrimaryName,
            address,
            reverseRecord,
            setReverseRecord,
            started: registrationData.started,
          }}
        />
      )}
      <MobileFullWidth>
        {isReserved ? (
          <Button data-testid="next-button" disabled>
            Reserved name
          </Button>
        ) : isTooShort ? (
          <Button data-testid="next-button" disabled>
            Name too short
          </Button>
        ) : blockedByNftGate && !credit ? (
          <Button data-testid="next-button" disabled>
            SimpleX NFT required
          </Button>
        ) : terms.isLoading || terms.isFetching ? (
          <Button data-testid="next-button" disabled loading>
            {t('action.next', { ns: 'common' })}
          </Button>
        ) : terms.required && !acceptance.acceptedTerms ? (
          <Button data-testid="next-button" disabled>
            {terms.text !== undefined ? 'Accept the terms to continue' : 'Terms unavailable'}
          </Button>
        ) : !!address && !declared ? (
          <Button data-testid="next-button" disabled>
            Confirm the sanctions declaration to continue
          </Button>
        ) : nameCheck.status === 'loading' ? (
          <Button data-testid="next-button" disabled loading>
            {t('action.next', { ns: 'common' })}
          </Button>
        ) : nameCheck.status === 'walletRefused' ? (
          <Helper alert="error" alignment="horizontal" data-testid="wallet-refused">
            <div>
              <Typography weight="bold">{t('steps.pricing.walletRefused.title')}</Typography>
              <Typography>{t('steps.pricing.walletRefused.subtitle')}</Typography>
            </div>
          </Helper>
        ) : nameCheck.status === 'unavailable' ? (
          <Helper alert="error" alignment="horizontal" data-testid="name-unavailable">
            <div>
              <Typography weight="bold">
                {t('steps.pricing.unavailable.title', { name: beautifiedName })}
              </Typography>
              <Typography>{t('steps.pricing.unavailable.subtitle')}</Typography>
            </div>
          </Helper>
        ) : nameCheck.status === 'error' ? (
          <Helper alert="error" data-testid="name-check-failed">
            <Typography>{t('steps.pricing.checkFailed')}</Typography>
            <Button size="small" colorStyle="accentSecondary" onClick={() => nameCheck.retry()}>
              {t('action.tryAgain', { ns: 'common' })}
            </Button>
          </Helper>
        ) : credit ? (
          <AllowanceButton
            covers={covers}
            paysGas={
              fullEstimate.estimatedGasLoading || balance === undefined
                ? undefined
                : balance.value >= estimatedGasFee
            }
            onClick={() =>
              callback({
                reverseRecord,
                seconds,
                paymentMethodChoice: PaymentMethod.allowance,
                durationType,
                terms: acceptance.acceptedTerms,
                credit,
                declaration,
              })
            }
          />
        ) : (
          <ActionButton
            {...{
              address,
              hasPendingMoonpayTransaction,
              hasFailedMoonpayTransaction,
              paymentMethodChoice,
              reverseRecord,
              callback,
              initiateMoonpayRegistrationMutation,
              seconds,
              balance,
              totalRequiredBalance,
              estimatedTotal,
              ethPrice,
              durationType,
              terms: acceptance.acceptedTerms,
              declaration,
              autoNext:
                !!linkRecords &&
                !terms.required &&
                hasConnected &&
                reservedLoaded &&
                nftLoaded &&
                minCharLength !== undefined &&
                !fullEstimate.priceLoading,
            }}
          />
        )}
      </MobileFullWidth>
    </StyledCard>
  )
}

export default Pricing
