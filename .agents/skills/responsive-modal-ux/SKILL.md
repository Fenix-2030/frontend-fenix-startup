---
name: responsive-modal-ux
description: Improve an existing modal's usability across phone, tablet, desktop, touch, keyboard, and virtual-keyboard contexts while preserving the product's design system; apply one modal at a time.
---

# Responsive modal UX

Use this skill when adapting a modal or dialog to different screen sizes or input methods. Treat responsive work as an interaction adaptation, not just narrower dimensions. Preserve the existing visual system, dialog semantics, copy, and task flow unless the product owner approves a redesign.

## Progressive workflow

1. **Scope one modal.** Confirm the screen, user task, opening and dismissal paths, form/error/loading states, and design source. Inspect the existing dialog primitive and nearby implementations before changing shared components.
2. **Find the actual constraint.** Check narrow portrait, short landscape, tablet, and desktop. Identify clipping, overflow, obscured fields/actions, keyboard overlap, tiny touch targets, or focus problems. Do not solve an unobserved problem with a new dependency or a second modal system.
3. **Choose the smallest adaptation.** Prefer the project's established dialog component and tokens. Reflow or scroll long content inside the dialog; respect safe areas when drawing edge-to-edge; keep primary and dismissal actions reachable. Use `VisualViewport` only when testing confirms the software keyboard or browser chrome changes the visible area in a way CSS viewport units alone do not handle.
4. **Preserve behavior.** Keep save/cancel, validation, errors, focus return, Escape/backdrop dismissal, and busy-state protections intact. Reuse the dialog primitive's focus and scroll management; do not add a competing focus trap or lock scrolling on `html`/`body`.
5. **Verify and record.** Run the relevant component tests and build/lint gates. Check 320px-wide portrait, a short mobile landscape viewport, tablet portrait/landscape, and desktop. With a software keyboard visible, focus and errors must remain visible and the primary actions reachable. Check touch targets, keyboard-only navigation, no horizontal overflow, and reduced-motion behavior. State whether evidence came from a real device or browser emulation; a screenshot proves layout, not touch gestures.
6. **Roll out gradually.** Ship the first modal independently. For each additional modal, create a separate issue, repeat the audit, and opt into shared responsive behavior only after verifying that modal's content and states. Do not mass-migrate dialogs or change their presentation by default.

## Checklist

- [ ] Dialog stays within the visible viewport and safe areas in portrait and landscape.
- [ ] Long content scrolls within the dialog without hiding its title, close control, or primary action.
- [ ] Opening the keyboard does not leave the focused field or its validation message obscured.
- [ ] No horizontal scrolling or controls smaller than the project's touch-target standard.
- [ ] Save, cancel, close, Escape/backdrop, focus entry/return, loading, and error states still work.
- [ ] Desktop layout and unrelated dialogs remain unchanged unless explicitly included in scope.
- [ ] Automated tests and responsive visual checks cover the changed modal.

## Example: Edit Team

The Edit Team form is the first opt-in use: its visible viewport bounds track mobile keyboard changes, its dialog scrolls within safe-area margins, and the existing team form, validation, focus, and save behavior stay in place. Other dialogs remain on the existing layout until a separate ticket applies and verifies this skill for them.
