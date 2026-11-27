import { describe, expect, it } from 'vitest';
import { atLeastOne, bumpCounter, flipStack, move, mulligan, nextTurn, setupDone, start } from './goldfish';
import type { Deck, GoldfishDef } from './types';

const cfg: GoldfishDef = { hand: 6, mulligans: 1, draw: 2, turn: 'Round', resources: { setup: 2, perTurn: 1 }, zones: ['main'] };
const deck: Deck = {
  id: 'd',
  name: 'd',
  format: 'f',
  created: 0,
  updated: 0,
  zones: { main: Array.from({ length: 20 }, (_, i) => ({ id: `C${i}`, qty: 3, owned: 0 })), leader: [{ id: 'L', qty: 1, owned: 0 }] },
};

describe('goldfish', () => {
  it('deals an opening hand from the deck zones only', () => {
    const f = start(deck, cfg);
    expect(f.hand).toHaveLength(6);
    expect(f.library).toHaveLength(54);
    expect(f.hand).not.toContain('L');
  });

  it('allows one mulligan', () => {
    let f = start(deck, cfg);
    f = mulligan(f);
    expect(f.mulligansLeft).toBe(0);
    expect(f.hand).toHaveLength(6);
    expect(f.library).toHaveLength(54);
    expect(mulligan(f)).toBe(f);
  });

  it('needs the setup resources before the first round, then draws and allows resourcing each round', () => {
    let f = start(deck, cfg);
    expect(setupDone(f, cfg)).toBe(false);
    f = move(f, 0, 'resources');
    f = move(f, 0, 'resources');
    expect(move(f, 0, 'resources')).toBe(f); // no third
    expect(setupDone(f, cfg)).toBe(true);
    f = nextTurn(f, cfg);
    expect([f.turn, f.hand.length, f.resourcesLeft]).toEqual([1, 4, 0]);
    f = nextTurn(f, cfg);
    expect([f.turn, f.hand.length, f.resourcesLeft]).toEqual([2, 6, 1]);
  });

  it('deals a stack sized from the deck and grows the counter each turn', () => {
    const op: GoldfishDef = {
      hand: 5,
      mulligans: 1,
      draw: 1,
      turn: 'Turn',
      zones: ['main'],
      stack: { name: 'Life', count: 5, countFrom: (d) => (d.zones.leader?.length ? 4 : 5) },
      counter: { name: 'DON!!', first: 1, perTurn: 2, max: 10 },
    };
    let f = start(deck, op);
    expect(f.stackSize).toBe(4);
    f = nextTurn(f, op);
    expect([f.stack.length, f.counter]).toEqual([4, 1]);
    for (let i = 0; i < 6; i++) f = nextTurn(f, op);
    expect(f.counter).toBe(10);
  });

  it('can size the hand from the deck and refill it each turn, with a health counter', () => {
    const uvs: GoldfishDef = {
      hand: 5,
      handFrom: () => 7,
      refill: true,
      mulligans: 1,
      draw: 0,
      turn: 'Turn',
      zones: ['main'],
      counter: { name: 'Health', first: 20, perTurn: 0, max: 0, firstFrom: () => 25 },
    };
    let f = start(deck, uvs);
    expect(f.hand).toHaveLength(7);
    f = nextTurn(f, uvs);
    expect(f.counter).toBe(25);
    f = move(f, 0, 'played');
    f = move(f, 0, 'played');
    f = nextTurn(f, uvs);
    expect(f.hand).toHaveLength(7);
    expect(f.counter).toBe(25);
    expect(bumpCounter(f, uvs, -3).counter).toBe(22);
  });

  it('redraws the opening hand until it holds a required card, and can take prizes into hand', () => {
    const basic = { id: 'C0', name: 'Basic', price: 0 };
    const idx = new Map([['C0', basic]]);
    const one: Deck = { ...deck, zones: { main: [{ id: 'C0', qty: 1, owned: 0 }, ...deck.zones.main.slice(1)] } };
    const pk: GoldfishDef = {
      hand: 7,
      mulligans: 0,
      draw: 1,
      turn: 'Turn',
      zones: ['main'],
      openingNeeds: { label: 'Basic Pokémon', test: (c) => c.name === 'Basic' },
      stack: { name: 'Prizes', count: 6, action: 'Take a prize', to: 'hand' },
    };
    let f = start(one, pk, idx);
    expect(f.hand).toContain('C0');
    f = nextTurn(f, pk);
    expect(f.stack).toHaveLength(6);
    const before = f.hand.length;
    f = flipStack(f, pk);
    expect([f.stack.length, f.hand.length]).toEqual([5, before + 1]);
  });

  it('always ends up with the required card, even when every shuffle misses it', () => {
    const basic = { id: 'C0', name: 'Basic', price: 0 };
    const idx = new Map([['C0', basic]]);
    // C0 is listed last, and this "random" never moves anything, so every redraw deals the same top 7.
    const one: Deck = { ...deck, zones: { main: [...deck.zones.main.slice(1), { id: 'C0', qty: 1, owned: 0 }] } };
    const pk: GoldfishDef = { hand: 7, mulligans: 0, draw: 1, turn: 'Turn', zones: ['main'], openingNeeds: { label: 'Basic', test: (c) => c.name === 'Basic' } };
    const stuck = () => 0.999999;
    const f = start(one, pk, idx, stuck);
    expect(f.hand).toContain('C0');
    expect(f.hand).toHaveLength(7);
    expect(f.hand.length + f.library.length).toBe(58);
  });

  it('computes the odds of drawing at least one of a card', () => {
    expect(atLeastOne(50, 0, 6)).toBe(0);
    expect(atLeastOne(50, 50, 6)).toBe(1);
    // 12 two-drops in 50 cards, 6-card hand: 1 - C(38,6)/C(50,6) ≈ 0.826
    expect(atLeastOne(50, 12, 6)).toBeCloseTo(0.826, 3);
  });
});
