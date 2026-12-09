---
name: responsive-base-ui-components
description: Adapt Base UI-backed components for mobile, tablet, desktop, touch, keyboard, and assistive technology while preserving the frontend design system; apply and verify one component at a time.
---

# Responsive Base UI components

Use this skill when creating or adapting any frontend component whose interaction must work across phones, tablets, and desktop. For interactive patterns, prefer the matching Base UI primitive and compose it with the project's visual components; do not use Base UI for static layout or force a migration when the existing implementation already meets the need. Base UI provides interaction primitives and accessibility behavior, not responsive visual layout. Preserve the design system and user flow.

## Workflow

1. **Inventory the component and primitive.** Search the project for existing Base UI usage and inspect the target, nearby consumers, shared wrappers, design tokens, and installed `@base-ui/react` version. Choose the primitive that matches the interaction model. Reuse the project's wrapper when one exists; confirm what it already owns (focus, dismissal, scroll locking, portal placement, and keyboard behavior) before adding custom logic.
2. **Define the interaction and constraints.** Identify the component's purpose, content and state variations, trigger and dismissal paths, available space, input methods, and relevant error/loading/empty states. Test realistic content, not only an empty or ideal state.
3. **Adapt layout to available space.** Use the project's responsive utilities and tokens first. Keep controls and important content visible, allow long content to scroll in the component where appropriate, respect safe areas for edge-to-edge surfaces, and prevent horizontal overflow. Use `VisualViewport` or custom viewport tracking only when reproduced behavior (such as a software keyboard covering a focused field) cannot be handled by the existing CSS and wrapper.
4. **Preserve primitive behavior.** Keep Base UI's semantics, focus management, keyboard interactions, and dismissal rules unless the component has a documented reason to override them. Do not layer a second focus trap, keyboard handler, or scroll lock over behavior the primitive already provides. Keep accessible names, descriptions, disabled/selected/highlighted states, and visible focus indicators correct at every size.
5. **Verify each component independently.** Check narrow portrait (including 320 CSS px where supported), short landscape, tablet portrait/landscape, and desktop. Test touch and keyboard-only use, browser zoom/text enlargement, reduced motion, overflow, and any relevant software-keyboard state. Use browser/device emulation when physical devices are unavailable and state which was used. Add focused tests for behavior changed; run the smallest relevant test plus the project's build and lint gates.
6. **Roll out progressively.** Adapt one component or use case per change. Keep responsive behavior opt-in when it changes a shared primitive's behavior, verify all affected consumers before enabling it broadly, and track remaining components separately. Do not mass-migrate or redesign unrelated screens.

## Current Base UI inventory

The current source uses Base UI `Dialog`, `Combobox`, and `Menu`. This is a starting inventory, not a limit or a guarantee: search source before each task because the project may add or remove primitives.

- **Dialog** (`src/components/Modal.tsx`, `src/components/ui/dialog.tsx`): constrain the popup to the visible area, keep the heading and primary/dismissal actions reachable, and let long content scroll inside it. Check safe areas, short viewports, mobile keyboard overlap, focus entry/return, Escape, backdrop dismissal, and busy-state protections. Reuse the established wrapper instead of creating a parallel dialog system.
- **Combobox** (`src/components/ComunaPicker.tsx`, `src/components/ui/combobox.tsx`): preserve input focus and combobox/listbox semantics while the software keyboard is open. Keep the popup anchored to its input, bounded by available viewport space, and scrollable when options exceed that space. Check keyboard navigation and selection as well as touch targets for trigger, clear, and options.
- **Menu** (`src/features/convocatoria/Partes.tsx`): make the trigger usable without hover, keep the popup positioned within available space, and verify touch activation, arrow-key navigation, Escape, item activation, and focus return. Use menu semantics for actions, not as a substitute for a form selector.
- **Other primitives:** consult the installed Base UI documentation and the project's existing wrapper before use. Choose a primitive that matches the interaction model; then apply the same viewport, input-method, accessibility, and rollout checks above.

## Project-specific conventions

- Reuse the components under `src/components/ui/` and the existing design tokens instead of styling raw primitives inconsistently.
- Portal content may need the project's theme scope (`pz-app`) to access CSS variables. Follow the established wrapper's portal/container behavior; do not move a portal to `body` without checking styles, stacking, and interaction scope.
- Use typed Base UI component props and existing helpers. Keep custom behavior small and evidence-driven, and avoid `any` casts or duplicate state machines.
- Responsive CSS changes presentation; it must not change the component's task flow or silently remove keyboard, pointer, or assistive-technology support.

## Checklist

- [ ] Existing wrappers, consumers, design tokens, and installed Base UI APIs were inspected.
- [ ] The layout works in narrow/short viewports, both orientations, and desktop without horizontal overflow.
- [ ] Content, focused controls, and primary actions remain visible and reachable when space is constrained.
- [ ] Touch and keyboard interactions both work; hover is not the only way to activate a control.
- [ ] Accessible semantics, names, focus indicators, focus return, and state announcements are preserved.
- [ ] Portal styling, safe areas, reduced motion, loading/error/empty states, and long content were checked where relevant.
- [ ] Tests and project build/lint checks cover the changed behavior; unmodified consumers remain unchanged.
- [ ] The change is limited to the requested component/use case, with remaining rollout tracked separately.
