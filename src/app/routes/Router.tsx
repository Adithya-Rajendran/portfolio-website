// The router of the page: one route for every path, which tells the shell each address it arrives at and gives the shell a way to write one.
import { createRouter, useLocation, useNavigate, type RouterHistory } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { createContext, createEffect, useContext } from 'solid-js';

export interface AddressSink {
  attach(write: (url: string, replace: boolean) => void): void;
  arrived(address: string): void;
}

const SinkContext = createContext<AddressSink>();

function Place(): JSX.Element {
  const sink = useContext(SinkContext);
  const location = useLocation();
  const navigate = useNavigate();
  sink.attach((url, replace) => navigate(url, { replace, resolve: false, scroll: false }));
  createEffect(() => location.pathname + location.search + location.hash, (address) => sink.arrived(address));
  return null;
}

export function addressRouter(history: RouterHistory, sink: AddressSink) {
  const Router = createRouter({ routes: [{ path: '*rest', component: Place }], explicitLinks: true, history });
  return function Addresses(props: { children: JSX.Element }): JSX.Element {
    return (
      <SinkContext value={sink}>
        <Router>
          {(route) => (
            <>
              {props.children}
              {route.children}
            </>
          )}
        </Router>
      </SinkContext>
    );
  };
}
