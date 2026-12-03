// bounded(): a wait that ends when its promise settles or when its time is up, and that never throws.
export function bounded(p: Promise<unknown> | null | undefined, ms: number, what = 'a wait'): Promise<boolean> {
  return new Promise<boolean>((done) => {
    const timer = setTimeout(() => { console.warn(what + ' did not end in ' + ms + ' ms, the station goes on'); done(false); }, ms);
    Promise.resolve(p).then(
      () => { clearTimeout(timer); done(true); },
      (e: unknown) => { clearTimeout(timer); console.warn(what + ' failed, the station goes on', e); done(false); },
    );
  });
}
