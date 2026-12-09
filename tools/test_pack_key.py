# Tests for tools/ci/pack-key.sh: the same key for the same pack inputs, and a new key when an input changes
import os, re, shutil, subprocess, tempfile, unittest

TOOLS = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(TOOLS, 'ci', 'pack-key.sh')
INPUTS = ['assets-src/lobby/scene.json', 'assets-src/lobby/tex/a.webp', 'assets-src/about/room.glb', 'tools/pack.py', 'tools/geomcheck.py',
          'tools/get-pack-tools.sh', 'tools/ci/pack.Dockerfile', 'tools/ci/pack-rooms.sh']
OTHERS = ['README.md', 'src/app/main.ts', 'tools/ci/cf-build.sh', 'tools/test_pack.py', 'tools/ci/run.sh', 'data/profile.json']
ENV = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1', LC_ALL='C')


def git(repo, *args):
    cmd = ['git', '-C', repo, '-c', 'user.name=test', '-c', 'user.email=test', '-c', 'commit.gpgsign=false', *args]
    return subprocess.run(cmd, check=True, capture_output=True, text=True, env=ENV).stdout


class PackKey(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp)

    def write(self, repo, rel, text):
        path = os.path.join(repo, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w') as f: f.write(text)

    def commit(self, repo, rel, text, message='change'):
        self.write(repo, rel, text)
        git(repo, 'add', '-A')
        git(repo, 'commit', '-q', '-m', message)

    def repo(self, name, message='first'):
        path = os.path.join(self.tmp, name)
        for rel in INPUTS + OTHERS: self.write(path, rel, rel + '\n')
        os.makedirs(os.path.join(path, 'tools', 'ci'), exist_ok=True)
        shutil.copy(SCRIPT, os.path.join(path, 'tools', 'ci', 'pack-key.sh'))
        git(path, 'init', '-q')
        git(path, 'add', '-A')
        git(path, 'commit', '-q', '-m', message)
        return path

    def key(self, repo, cwd=None):
        r = subprocess.run(['bash', os.path.join(repo, 'tools', 'ci', 'pack-key.sh')], cwd=cwd or self.tmp, capture_output=True, text=True, env=ENV)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def test_the_key_is_one_line_of_16_hex_digits(self):
        self.assertRegex(self.key(self.repo('a')), r'\A[0-9a-f]{16}\n\Z')

    def test_the_same_tree_gives_the_same_key(self):
        a, b = self.repo('a', 'one message'), self.repo('b', 'another message')
        self.assertEqual(self.key(a), self.key(b))
        self.commit(a, 'README.md', 'other\n')
        self.commit(a, 'README.md', 'README.md\n')
        self.assertEqual(self.key(a), self.key(b))

    def test_each_input_change_gives_a_new_key(self):
        a = self.repo('a')
        seen = {self.key(a)}
        for rel in INPUTS + ['assets-src/writing/scene.json']:
            with self.subTest(rel=rel):
                self.commit(a, rel, 'changed ' + rel + '\n')
                k = self.key(a)
                self.assertNotIn(k, seen)
                seen.add(k)

    def test_a_mode_change_of_an_input_gives_a_new_key(self):
        a = self.repo('a')
        before = self.key(a)
        os.chmod(os.path.join(a, 'tools', 'pack.py'), 0o755)
        git(a, 'commit', '-q', '-am', 'mode')
        self.assertNotEqual(self.key(a), before)

    def test_a_removed_input_gives_a_new_key(self):
        a = self.repo('a')
        before = self.key(a)
        git(a, 'rm', '-q', 'assets-src/lobby/tex/a.webp')
        git(a, 'commit', '-q', '-m', 'remove')
        self.assertNotEqual(self.key(a), before)

    def test_other_changes_keep_the_key(self):
        a = self.repo('a')
        before = self.key(a)
        for rel in OTHERS + ['docs/new.md']:
            with self.subTest(rel=rel):
                self.commit(a, rel, 'changed ' + rel + '\n')
                self.assertEqual(self.key(a), before)

    def test_files_that_are_not_committed_keep_the_key(self):
        a = self.repo('a')
        before = self.key(a)
        self.write(a, 'tools/pack.py', 'not committed\n')
        self.write(a, 'assets-src/new/scene.json', 'not committed\n')
        self.assertEqual(self.key(a), before)

    def test_the_key_is_the_same_from_each_directory_and_in_a_shallow_clone(self):
        a = self.repo('a')
        self.commit(a, 'README.md', 'second\n')
        before = self.key(a)
        self.assertEqual(self.key(a, cwd=os.path.join(a, 'src', 'app')), before)
        self.assertEqual(self.key(a, cwd='/'), before)
        shallow = os.path.join(self.tmp, 'shallow')
        subprocess.run(['git', 'clone', '-q', '--depth', '1', 'file://' + a, shallow], check=True, capture_output=True, env=ENV)
        self.assertEqual(git(shallow, 'rev-parse', '--is-shallow-repository').strip(), 'true')
        self.assertEqual(self.key(shallow), before)

    def test_a_tree_with_no_inputs_fails(self):
        a = os.path.join(self.tmp, 'empty')
        self.write(a, 'README.md', 'x\n')
        os.makedirs(os.path.join(a, 'tools', 'ci'))
        shutil.copy(SCRIPT, os.path.join(a, 'tools', 'ci', 'pack-key.sh'))
        git(a, 'init', '-q')
        git(a, 'add', 'README.md')
        git(a, 'commit', '-q', '-m', 'x')
        r = subprocess.run(['bash', os.path.join(a, 'tools', 'ci', 'pack-key.sh')], capture_output=True, text=True, env=ENV)
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(r.stdout, '')

    def test_the_local_modules_of_pack_py_are_inputs(self):
        with open(os.path.join(TOOLS, 'pack.py')) as f: source = f.read()
        with open(SCRIPT) as f: script = f.read()
        names = {n.split(' as ')[0].strip() for line in re.findall(r'^\s*import (.+)$', source, re.M) for n in line.split(',')}
        names |= set(re.findall(r'^\s*from (\w+) import ', source, re.M))
        local = sorted(n for n in names if os.path.isfile(os.path.join(TOOLS, n + '.py')))
        self.assertEqual(local, ['geomcheck'])
        for n in local: self.assertIn(f'tools/{n}.py', script)


if __name__ == '__main__':
    unittest.main()
