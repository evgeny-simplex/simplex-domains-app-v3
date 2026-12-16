import { useTranslation } from 'react-i18next'

import { Skeleton } from '@ensdomains/thorin'

import {
  Container as InvoiceContainer,
  LineItem as InvoiceLineItem,
} from '@app/components/@atoms/Invoice/Invoice'
import { makeDisplay } from '@app/utils/currency'
import { AllowanceAmount } from '@app/utils/snrcSponsor'
import { formatDurationOfDates } from '@app/utils/utils'

type Props = {
  seconds: number
  allowance?: AllowanceAmount
  price?: { base: bigint; premium: bigint }
  estimatedGasFee?: bigint
}

const AllowanceInvoice = ({ seconds, allowance, price, estimatedGasFee }: Props) => {
  const { t } = useTranslation(['register', 'common'])
  const unit = allowance?.unit ?? 'usd'

  const items = [
    {
      label: t('invoice.timeRegistration', {
        time: formatDurationOfDates({
          startDate: new Date(),
          endDate: new Date(Date.now() + seconds * 1000),
          t,
        }),
      }),
      value: price?.base,
      symbol: unit,
    },
    ...(price?.premium
      ? [{ label: t('invoice.temporaryPremium'), value: price.premium, symbol: unit }]
      : []),
    { label: t('invoice.estimatedNetworkFee'), value: estimatedGasFee, symbol: 'eth' },
    {
      label: t('invoice.allowanceLeft'),
      value:
        allowance === undefined || !price
          ? undefined
          : allowance.amount - price.base - price.premium,
      symbol: unit,
    },
  ]

  return (
    <InvoiceContainer>
      {items.map(({ label, value, symbol }) => (
        <InvoiceLineItem key={label}>
          <div>{label}</div>
          <Skeleton loading={value === undefined}>
            <div>
              {symbol === 'credits'
                ? t('unit.credits', { count: Number(value ?? 0n), ns: 'common' })
                : makeDisplay({ value: value ?? 0n, symbol })}
            </div>
          </Skeleton>
        </InvoiceLineItem>
      ))}
    </InvoiceContainer>
  )
}

export default AllowanceInvoice
