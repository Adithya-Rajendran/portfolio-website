// The command line of the page generator, the entry of its server build
import { main } from './build.ts';
import { Exit } from './errors.ts';

try {
  main(process.argv.slice(2));
} catch (e) {
  if (!(e instanceof Exit)) throw e;
  process.stderr.write(e.message + '\n');
  process.exitCode = 1;
}
