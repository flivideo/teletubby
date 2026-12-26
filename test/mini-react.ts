import * as React from 'react';

/**
 * Just enough of React to press a button in a node test. The repo has no DOM library, so this calls the
 * app's own components under React's hook dispatcher and hands back plain elements to read and press.
 * State lives per place in the tree; `tree()` renders again with whatever was set since.
 */

export interface El {
  type: unknown;
  key: string | null;
  props: Record<string, any>;
}

const internals = (React as any).__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentDispatcher;

export function mount(component: (props: any) => unknown, props: Record<string, unknown> = {}) {
  const slots = new Map<string, unknown[]>();
  const effects: (() => unknown)[] = [];
  const ran = new Set<string>();

  const call = (path: string, fn: (p: any) => unknown, p: unknown): unknown => {
    const state = slots.get(path) ?? [];
    slots.set(path, state);
    let at = 0;
    const slot = <T>(init: () => T): [T, number] => {
      const i = at++;
      if (!(i in state)) state[i] = init();
      return [state[i] as T, i];
    };
    const effect = (run: () => unknown): void => {
      const id = `${path}#${at++}`;
      if (!ran.has(id)) {
        ran.add(id);
        effects.push(run);
      }
    };
    const before = internals.current;
    internals.current = {
      useState: (init: unknown) => {
        const [value, i] = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
        const set = (next: unknown): void => {
          state[i] = typeof next === 'function' ? (next as (v: unknown) => unknown)(state[i]) : next;
        };
        return [value, set];
      },
      useRef: (init: unknown) => slot(() => ({ current: init }))[0],
      useMemo: (make: () => unknown) => make(),
      useCallback: (fn_: unknown) => fn_,
      useEffect: effect,
      useLayoutEffect: effect,
      useDebugValue: () => {},
      useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
    };
    try {
      return fn(p);
    } finally {
      internals.current = before;
    }
  };

  const expand = (node: unknown, path: string, depth: number): unknown => {
    if (Array.isArray(node)) return node.map((child, i) => expand(child, `${path}.${i}`, depth));
    if (!node || typeof node !== 'object' || !('props' in node)) return node;
    const el = node as El;
    const here = `${path}/${el.key ?? ''}`;
    if (typeof el.type === 'function' && depth > 0) {
      const name = `${here}:${el.type.name}`;
      return expand(call(name, el.type as (p: any) => unknown, el.props), name, depth - 1);
    }
    return { ...el, props: { ...el.props, children: expand(el.props.children, here, depth) } };
  };

  return {
    /** Render now. `depth` 0 calls only the component itself. */
    tree: (depth = 20): unknown => expand(call('root', component, props), 'root', depth),
    /** Run the effects seen by the renders so far, each once. */
    runEffects: (): void => {
      for (const run of effects.splice(0)) run();
    },
  };
}

export const all = (node: unknown, match: (el: El) => boolean): El[] => {
  if (Array.isArray(node)) return node.flatMap((child) => all(child, match));
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const el = node as El;
  return [...(match(el) ? [el] : []), ...all(el.props.children, match)];
};

export const text = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(text).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return node && typeof node === 'object' && 'props' in node ? text((node as El).props.children) : '';
};

const event = { preventDefault: () => {}, stopPropagation: () => {} };

/** What a mouse click does: the button's own onClick, then a form submit only for a submit button. */
export const click = (tree: unknown, label: string): void => {
  const inForm = (form: El): El | undefined =>
    all(form, (el) => el.type === 'button' && text(el).trim() === label)[0];
  const button = all(tree, (el) => el.type === 'button' && text(el).trim() === label)[0];
  if (!button) throw new Error(`no button "${label}"`);
  if (button.props.disabled) return;
  button.props.onClick?.(event);
  if (button.props.type !== 'button') {
    all(tree, (el) => el.type === 'form' && Boolean(inForm(el)))[0]?.props.onSubmit?.(event);
  }
};

/** What Enter in a form's input does. */
export const submit = (tree: unknown, holding: string): void => {
  const form = all(tree, (el) => el.type === 'form' && text(el).includes(holding))[0];
  if (!form) throw new Error(`no form holding "${holding}"`);
  form.props.onSubmit(event);
};

export const type = (tree: unknown, placeholder: string, value: string): void => {
  const input = all(tree, (el) => el.type === 'input' && String(el.props.placeholder).includes(placeholder))[0];
  if (!input) throw new Error(`no input "${placeholder}"`);
  input.props.onChange({ target: { value } });
};
