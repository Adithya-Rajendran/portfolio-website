// Component tests of the demo of the page layer: the UI SDK pattern check and the Solid diagnostics.
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render, cleanup } from '@solidjs/testing-library';
import { createSignal, flush, onCleanup } from 'solid-js';
import { checkPattern, settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectDiagnostic, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import { StationContext, stationState } from '../state/station.ts';
import { fakeStation } from '../test/fake-station.ts';
import { Demo } from './Demo.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

function show() {
  const fake = fakeStation();
  const view = render(() => (
    <StationContext value={{ station: fake.station, state: stationState(fake.station) }}>
      <Demo />
    </StationContext>
  ));
  return { ...fake, view };
}

afterEach(cleanup);

describe('Demo', () => {
  it('shows the view of the Station and sets the view that the visitor picks', async () => {
    const { view, setView, values } = show();
    await settle();
    flush();
    const group = view.getByRole('radiogroup', { name: 'Camera view' });
    const wide = view.getByRole('radio', { name: 'WIDE' });
    const close = view.getByRole('radio', { name: 'CLOSE' });
    expect(group.closest('section')?.getAttribute('aria-label')).toBe('Page layer demo');
    expect(wide.getAttribute('aria-checked')).toBe('true');
    await userEvent.click(close);
    flush();
    await settle();
    expect(setView).toHaveBeenLastCalledWith('close');
    expect(close.getAttribute('aria-checked')).toBe('true');
    values.view.set('wide');
    flush();
    await settle();
    expect(wide.getAttribute('aria-checked')).toBe('true');
  });

  it('passes the radio-group pattern check of UI SDK', async () => {
    const { view } = show();
    await settle();
    flush();
    await checkPattern(view.getByRole('radiogroup', { name: 'Camera view' }), 'radio-group');
  });

  it('makes no Solid diagnostics and no silent holds', async () => {
    const { artifact } = await captureArtifact(async () => {
      const { view } = show();
      await settle();
      flush();
      await userEvent.click(view.getByRole('radio', { name: 'CLOSE' }));
      flush();
      await settle();
    }, { scenario: 'demo view' });
    expectNoDiagnostics(artifact, { allow: [] });
    expectNoSilentHolds(artifact);
  });

  it('has a diagnostics gate that sees a cleanup without an owner and a read outside a tracking scope', async () => {
    const [count] = createSignal(0);
    function Frozen() {
      // eslint-disable-next-line solid/reactivity
      const once = count();
      return <p>{once}</p>;
    }
    const { artifact } = await captureArtifact(async () => {
      onCleanup(() => {});
      render(() => <Frozen />);
      await settle();
    }, { scenario: 'gate check' });
    expectDiagnostic(artifact, 'NO_OWNER_CLEANUP');
    expectDiagnostic(artifact, 'STRICT_READ_UNTRACKED');
  });
});
