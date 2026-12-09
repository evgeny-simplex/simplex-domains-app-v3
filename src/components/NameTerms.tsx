import Markdown from 'markdown-to-jsx'
import { ComponentPropsWithoutRef, useEffect, useRef, useState } from 'react'
import styled, { css } from 'styled-components'
import { match, P } from 'ts-pattern'

import { Button, Checkbox, CheckboxRow, Dialog, Helper, Typography } from '@ensdomains/thorin'

import { Outlink } from '@app/components/Outlink'
import { SANCTIONS_DECLARATION_VERSION } from '@app/constants/simplex'
import { useNameTerms } from '@app/hooks/useNameTerms'
import { useTermsAcceptance } from '@app/hooks/useTermsAcceptance'

const TermsBox = styled.div(
  ({ theme }) => css`
    max-height: ${theme.space['64']};
    overflow-y: auto;
    padding: ${theme.space['4']} ${theme.space['5']};
    border: 1px solid ${theme.colors.border};
    border-radius: ${theme.radii.large};
    color: ${theme.colors.textPrimary};
    font-size: ${theme.fontSizes.small};
    line-height: 1.6;

    /* shadows at the top and the bottom only while more text lies beyond them */
    background:
      linear-gradient(${theme.colors.backgroundPrimary} 30%, transparent) center top,
      linear-gradient(transparent, ${theme.colors.backgroundPrimary} 70%) center bottom,
      radial-gradient(farthest-side at 50% 0, rgba(0, 0, 0, 0.12), transparent) center top,
      radial-gradient(farthest-side at 50% 100%, rgba(0, 0, 0, 0.12), transparent) center bottom;
    background-color: ${theme.colors.backgroundPrimary};
    background-repeat: no-repeat;
    background-size:
      100% ${theme.space['10']},
      100% ${theme.space['10']},
      100% ${theme.space['3']},
      100% ${theme.space['3']};
    background-attachment: local, local, scroll, scroll;
    @media (max-width: ${theme.breakpoints.sm}px) {
      padding: ${theme.space['3']} ${theme.space['4']};
    }
    &:focus-visible {
      outline: 2px solid ${theme.colors.accent};
      outline-offset: 2px;
    }
    h1,
    h2 {
      font-weight: ${theme.fontWeights.bold};
      line-height: 1.3;
    }
    h1 {
      font-size: ${theme.fontSizes.large};
      margin: 0 0 ${theme.space['3']};
    }
    h2 {
      font-size: ${theme.fontSizes.body};
      margin: ${theme.space['5']} 0 ${theme.space['2']};
    }
    p,
    ul {
      margin: 0 0 ${theme.space['3']};
    }
    ul {
      list-style: disc;
      padding-left: ${theme.space['5']};
    }
    li + li {
      margin-top: ${theme.space['1.5']};
    }
    > :last-child > :last-child {
      margin-bottom: 0;
    }
  `,
)

const RestrictionsButton = styled.button(
  ({ theme }) => css`
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    color: ${theme.colors.accent};
    cursor: pointer;
  `,
)

const RestrictionsText = styled.div(
  ({ theme }) => css`
    display: flex;
    flex-direction: column;
    gap: ${theme.space['3']};
    width: 100%;
  `,
)

const RestrictedList = styled.ul(
  ({ theme }) => css`
    list-style: disc;
    padding-left: ${theme.space['5']};
    color: ${theme.colors.textPrimary};
    font-size: ${theme.fontSizes.body};
    line-height: ${theme.lineHeights.body};
    li + li {
      margin-top: ${theme.space['1.5']};
    }
  `,
)

const RESTRICTED = [
  'anyone located in North Korea, Crimea (including Sevastopol), or the Donetsk or Luhansk regions of Ukraine;',
  'Russian and Belarusian nationals and residents, unless they are also Swiss, EEA or UK nationals or hold a Swiss, EEA or UK residence permit;',
  'anyone buying or registering a name for the government of Iran, Cuba, North Korea, Russia or Belarus, or for the Cuban Communist Party;',
  'Cuban government and Communist Party officials;',
  'anyone on a sanctions list, or buying or registering a name for someone who is.',
]

const SanctionsRestrictions = ({ open, onClose }: { open: boolean; onClose: () => void }) => (
  <Dialog variant="blank" open={open} onDismiss={onClose}>
    <Dialog.CloseButton onClick={onClose} />
    <Dialog.Heading
      title="Sanctions restrictions"
      subtitle={`Version ${SANCTIONS_DECLARATION_VERSION}`}
    />
    <Dialog.Content data-testid="sanctions-restrictions">
      <RestrictionsText>
        <Typography>
          You confirm that these restrictions do not apply to you by ticking the box when you buy or
          register a name.
        </Typography>
        <Typography>SimpleX names cannot be bought or registered by:</Typography>
        <RestrictedList>
          {RESTRICTED.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </RestrictedList>
      </RestrictionsText>
    </Dialog.Content>
  </Dialog>
)

const DeclarationRow = styled.div(
  ({ theme }) => css`
    display: flex;
    align-items: center;
    gap: ${theme.space['3']};
    width: 100%;
  `,
)

const DeclarationText = styled.label(
  ({ theme }) => css`
    flex: 1;
    color: ${theme.colors.textPrimary};
    font-size: ${theme.fontSizes.body};
    line-height: ${theme.lineHeights.body};
    cursor: pointer;
    @media (max-width: ${theme.breakpoints.sm}px) {
      font-size: ${theme.fontSizes.small};
    }
  `,
)

export const DeclarationCheck = ({
  declared,
  setDeclared,
}: {
  declared: boolean
  setDeclared: (declared: boolean) => void
}) => {
  const [restrictionsOpen, setRestrictionsOpen] = useState(false)
  const box = useRef<HTMLInputElement>(null)
  const [boxId, setBoxId] = useState<string>()
  useEffect(() => setBoxId(box.current?.id), [])
  return (
    <DeclarationRow>
      <div>
        <Checkbox
          ref={box}
          data-testid="declaration-accept"
          label="I confirm that sanctions don't apply to me."
          hideLabel
          checked={declared}
          onChange={(e) => setDeclared(e.target.checked)}
        />
      </div>
      <DeclarationText htmlFor={boxId}>
        I confirm that{' '}
        <RestrictionsButton
          type="button"
          data-testid="sanctions-restrictions-button"
          onClick={(e) => {
            e.preventDefault()
            setRestrictionsOpen(true)
          }}
        >
          sanctions
        </RestrictionsButton>{' '}
        don&apos;t apply to me.
      </DeclarationText>
      <SanctionsRestrictions open={restrictionsOpen} onClose={() => setRestrictionsOpen(false)} />
    </DeclarationRow>
  )
}

const Content = styled.div(
  ({ theme }) => css`
    display: flex;
    flex-direction: column;
    gap: ${theme.space['4']};
    width: 100%;
  `,
)

// The terms as fetched from their link, rendered from their markdown; HTML in them shows as text.
export const TermsText = ({
  text,
  ...props
}: { text: string } & ComponentPropsWithoutRef<'div'>) => (
  // focusable, so the terms scroll from the keyboard too
  <TermsBox tabIndex={0} aria-label="Terms" {...props}>
    <Markdown options={{ disableParsingRawHTML: true }}>{text}</Markdown>
  </TermsBox>
)

const KIND_TEXTS = {
  general: {
    title: 'SimpleX general terms',
    description:
      'Registering, receiving or renewing this name requires accepting the SimpleX general terms.',
    accept: 'I accept the SimpleX general terms',
    unset:
      "The general terms are not available, so names can't be registered, received or renewed now.",
  },
  community: {
    title: 'Community name',
    description:
      'Registering, receiving or renewing this name requires accepting the community terms.',
    accept: 'I accept the community terms',
    unset:
      "The community terms are not available, so this name can't be registered, received or renewed now.",
  },
}

type Props = {
  terms: ReturnType<typeof useNameTerms>
  acceptance: ReturnType<typeof useTermsAcceptance>
}

export const NameTerms = ({ terms, acceptance }: Props) => (
  <Helper alert="info" alignment="horizontal" data-testid="terms">
    <Content>
      {terms.kind && (
        <div>
          <Typography weight="bold">{KIND_TEXTS[terms.kind].title}</Typography>
          <Typography>{KIND_TEXTS[terms.kind].description}</Typography>
        </div>
      )}
      {match(terms)
        .with({ isLoading: true }, () => <Typography>Loading the terms…</Typography>)
        .with({ kind: P.string, text: P.string }, ({ kind, text, readerUrl }) => (
          <>
            <TermsText data-testid="terms-text" text={text} />
            {readerUrl && (
              <Outlink href={readerUrl} data-testid="terms-reader">
                View this version
              </Outlink>
            )}
            <CheckboxRow
              data-testid="terms-accept"
              label={KIND_TEXTS[kind].accept}
              checked={!!acceptance.acceptedTerms}
              onChange={(e) => acceptance.setAccepted(e.target.checked)}
            />
          </>
        ))
        .with({ isError: true }, () => (
          <>
            <Typography color="red" data-testid="terms-load-failed">
              The terms can&apos;t be loaded now.
            </Typography>
            <div>
              <Button
                size="small"
                colorStyle="accentSecondary"
                data-testid="terms-retry"
                onClick={terms.retry}
              >
                Try again
              </Button>
            </div>
          </>
        ))
        .with({ kind: P.string }, ({ kind }) => (
          <Typography color="red" data-testid="terms-unset">
            {KIND_TEXTS[kind].unset}
          </Typography>
        ))
        .otherwise(() => null)}
    </Content>
  </Helper>
)
