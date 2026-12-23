// @vitest-environment jsdom

/** Formular: Passwortschutz nimmt die Library von der Startseite und schliesst die Freigabe aus. */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { Form } from '@ks/ui'
import { VisitorPasswordField } from '@/components/settings/public/visitor-password-field'
import type { PublicFormValues } from '@/components/settings/public/public-form'

function Probe({ werte, passwordSet = false }: { werte: Partial<PublicFormValues>; passwordSet?: boolean }) {
  const form = useForm<PublicFormValues>({ defaultValues: { showOnHomepage: true, requiresAuth: false, passwordProtected: false, password: '', ...werte } })
  return (
    <Form {...form}>
      <VisitorPasswordField form={form} passwordSet={passwordSet} />
      <output>{JSON.stringify(form.watch(['showOnHomepage', 'passwordProtected', 'password']))}</output>
    </Form>
  )
}
const stand = () => JSON.parse(screen.getByRole('status').textContent ?? '')

afterEach(cleanup)

describe('VisitorPasswordField', () => {
  it('Einschalten nimmt sie von der Startseite; Ausschalten verwirft die Eingabe', () => {
    render(<Probe werte={{}} />)
    expect(screen.queryByLabelText('Passwort')).toBeNull()
    fireEvent.click(screen.getByRole('switch'))
    expect(stand()).toEqual([false, true, ''])
    fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: 'sommerwiese' } })
    fireEvent.click(screen.getByRole('switch'))
    expect(stand()).toEqual([false, false, ''])
  })
  it('ist mit „nur für freigegebene Benutzer“ gesperrt', () => {
    render(<Probe werte={{ requiresAuth: true }} />)
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
  })
  it('sagt, dass ein Passwort gesetzt ist, ohne es zu zeigen', () => {
    render(<Probe werte={{ passwordProtected: true, showOnHomepage: false }} passwordSet />)
    expect((screen.getByLabelText('Neues Passwort') as HTMLInputElement).value).toBe('')
    expect(screen.getByText(/Ein Passwort ist gesetzt/)).toBeTruthy()
  })
})
