// Node 25 puts its own localStorage, with no working methods, over jsdom's. Tests need the browser's one.
const { jsdom } = globalThis as unknown as { jsdom: { window: Window } }
for (const name of ['localStorage', 'sessionStorage'] as const)
  Object.defineProperty(window, name, { configurable: true, value: jsdom.window[name] })
