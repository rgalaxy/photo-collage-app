import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SeaClockComponent } from './sea-clock.component';

describe('SeaClockComponent', () => {
  let fixture: ComponentFixture<SeaClockComponent>;
  const el = (): HTMLElement => fixture.nativeElement;
  const show = (clock: string, share: number, chapter: number, hurry = false): void => {
    for (const [k, v] of Object.entries({ clock, share, chapter, hurry })) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
  };
  beforeEach(() => { fixture = TestBed.createComponent(SeaClockComponent); });

  it('tells the time and the hour, also to a screen reader', () => {
    show('4:48', 0.04, 0);
    expect(el().querySelector('.time')?.textContent).toBe('4:48');
    expect(el().querySelector('small')?.textContent).toBe('Dawn');
    expect(el().getAttribute('role')).toBe('timer');
    expect(el().getAttribute('aria-label')).toBe('4:48 left, Dawn');
  });

  it('colours one more panel each hour', () => {
    const lit = [0, 1, 2, 3, 4].map(hour => { show('1:00', hour / 5, hour); return el().querySelectorAll('.tint.on').length; });
    expect(lit).toEqual([4, 8, 12, 16, 20]);
  });

  it('moves the sun to the right, and swaps it for the moon at night', () => {
    const x = (): number => Number(/translate\((\S+)/.exec([...el().querySelectorAll('g[transform]')][0].getAttribute('transform') ?? '')?.[1]);
    show('4:00', 0.2, 1);
    const early = x();
    expect(el().querySelector('.sun')).not.toBeNull();
    show('0:12', 0.96, 4, true);
    expect(x()).toBeGreaterThan(early);
    expect(el().querySelector('.sun')).toBeNull();
    expect(el().querySelector('.moon')).not.toBeNull();
    expect(el().classList).toContain('hurry');
  });
});
