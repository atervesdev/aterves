import { StateEffect, StateField } from "@codemirror/state";

export const setFocusEffect = StateEffect.define<boolean>();

export const focusField = StateField.define<boolean>({
  create: () => false,
  update(val, tr) {
    for (const e of tr.effects) {
      if (e.is(setFocusEffect)) return e.value;
    }
    return val;
  },
});
