import type userEvent from '@testing-library/user-event'

type User = ReturnType<typeof userEvent.setup>

/**
 * Deja `text` en un campo de texto de una sola vez (clic + pegar), como quien pega un valor copiado.
 * Igual que `user.type`, hace clic en el campo y agrega el texto al final de lo que ya tenga.
 *
 * SCRUM-210: `user.type` espera un `setTimeout(0)` real, despacha 5 eventos (keydown, keypress,
 * beforeinput, input, keyup) y fuerza un render de React POR CARÁCTER. En los formularios de varios
 * pasos, los datos de preparación sumaban ~75 pulsaciones por test (más de la mitad de su CPU) y,
 * con la CPU del runner self-hosted repartida entre ~15 archivos en paralelo, el test pasaba de los
 * 5 s del timeout. Pegar despacha `paste` y UN solo `input`: el `onChange`, la validación y el
 * estado del campo se ejercitan igual, con un render en vez de uno por letra.
 *
 * Es para datos de preparación. Donde lo que se verifica ES el tecleo (contador de caracteres,
 * Enter, foco mientras se escribe, filtro del combobox) se sigue usando `user.type`.
 */
export async function fillField(user: User, field: HTMLElement, text: string): Promise<void> {
  await user.click(field)
  await user.paste(text)
}
