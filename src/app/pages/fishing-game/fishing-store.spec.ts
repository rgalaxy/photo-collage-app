import { load, save } from './fishing-store';

describe('What the fishing game remembers', () => {
  const box = new Map<string, string>(), real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  afterAll(() => { if (real) Object.defineProperty(globalThis, 'localStorage', real); });
  beforeEach(() => {
    box.clear();
    const fake = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } };
    Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  });

  it('comes back as it was saved', () => {
    const mine = load();
    Object.assign(mine, { best: 321, relaxed: true, rod: 'needle', music: 0, effects: 0.4 });
    mine.lessons.tug = 2;
    save(mine);
    expect(load()).toEqual(mine);
  });

  it('starts fresh when the saved text is broken or from something else', () => {
    const fresh = load();
    for (const text of ['{oops', 'null', '7', '{"best":"lots","music":9,"effects":-1,"rod":"laser","lessons":3}']) {
      box.set('tiny-tides', text);
      expect(load()).withContext(text).toEqual(fresh);
    }
  });

  it('keeps working when the browser refuses to save', () => {
    Object.defineProperty(globalThis, 'localStorage', { get: () => { throw new Error('blocked'); }, configurable: true });
    expect(() => save(load())).not.toThrow();
    expect(load().best).toBe(0);
  });
});
