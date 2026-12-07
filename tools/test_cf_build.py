# Tests for tools/ci/cf-build.sh: the checks of the release files before it extracts the rooms
import hashlib, io, os, shutil, subprocess, tarfile, tempfile, unittest

TOOLS = os.path.dirname(os.path.abspath(__file__))
ENV = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1', LC_ALL='C')
NOT_PUBLISHED = 'is not published yet; the packer publishes it, then retry the build'


def git(repo, *args):
    cmd = ['git', '-C', repo, '-c', 'user.name=test', '-c', 'user.email=test', '-c', 'commit.gpgsign=false', *args]
    return subprocess.run(cmd, check=True, capture_output=True, text=True, env=ENV).stdout


def entry(name, kind=tarfile.REGTYPE, data=b'', link=''):
    info = tarfile.TarInfo(name)
    info.type, info.size, info.linkname, info.mode = kind, len(data), link, 0o755 if kind == tarfile.DIRTYPE else 0o644
    return info, io.BytesIO(data) if kind == tarfile.REGTYPE else None


def room():
    return [entry('public/assets/lobby', tarfile.DIRTYPE)] + [entry(f'public/assets/lobby/{f}', data=b'{}') for f in ('scene.json', 'room.glb', 'room.head.json')]


class Release(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp)
        self.repo = os.path.join(self.tmp, 'repo')
        os.makedirs(os.path.join(self.repo, 'tools', 'ci'))
        os.makedirs(os.path.join(self.repo, 'assets-src', 'lobby'))
        for name in ('pack-key.sh', 'cf-build.sh'): shutil.copy(os.path.join(TOOLS, 'ci', name), os.path.join(self.repo, 'tools', 'ci', name))
        with open(os.path.join(self.repo, 'assets-src', 'lobby', 'scene.json'), 'w') as f: f.write('{}\n')
        git(self.repo, 'init', '-q')
        git(self.repo, 'add', '-A')
        git(self.repo, 'commit', '-q', '-m', 'x')
        key = subprocess.run(['bash', os.path.join(self.repo, 'tools', 'ci', 'pack-key.sh')], check=True, capture_output=True, text=True, env=ENV).stdout.strip()
        self.base = os.path.join(self.tmp, 'releases')
        self.release = os.path.join(self.base, 'rooms-' + key)
        self.key = key

    def publish(self, entries, sums=None):
        os.makedirs(self.release, exist_ok=True)
        path = os.path.join(self.release, 'rooms.tar.gz')
        with tarfile.open(path, 'w:gz') as t:
            for info, data in entries: t.addfile(info, data)
        with open(path, 'rb') as f: digest = hashlib.sha256(f.read()).hexdigest()
        with open(path + '.sha256', 'w') as f: f.write(sums if sums is not None else f'{digest}  rooms.tar.gz\n')
        return digest

    def build(self):
        env = dict(ENV, ROOMS_URL_BASE='file://' + self.base)
        return subprocess.run(['bash', 'tools/ci/cf-build.sh'], cwd=self.repo, capture_output=True, text=True, env=env, timeout=120)

    def fails(self, message):
        r = self.build()
        self.assertNotEqual(r.returncode, 0)
        self.assertIn(message, r.stderr)
        self.assertNotIn('cf-build: tools', r.stdout)
        self.assertFalse(os.path.exists(os.path.join(self.repo, 'public', 'assets', 'lobby', 'evil')))

    def test_a_missing_release_fails_with_the_message_for_the_packer(self):
        self.fails(f'cf-build: rooms-{self.key} {NOT_PUBLISHED}')

    def test_a_good_release_builds_with_stand_ins_for_the_tools_and_pnpm(self):
        self.publish(room())
        bin_dir = os.path.join(self.tmp, 'bin')
        os.makedirs(bin_dir)
        with open(os.path.join(bin_dir, 'pnpm'), 'w') as f:
            f.write('#!/bin/bash\n[ "$1" != build ] || { mkdir -p dist && cp -r public/assets dist/assets; }\n')
        os.chmod(os.path.join(bin_dir, 'pnpm'), 0o755)
        with open(os.path.join(self.repo, 'tools', 'get-pack-tools.sh'), 'w') as f: f.write('[ "$*" = webp ]\n')
        env = dict(ENV, ROOMS_URL_BASE='file://' + self.base, PATH=bin_dir + os.pathsep + ENV['PATH'])
        r = subprocess.run(['bash', 'tools/ci/cf-build.sh'], cwd=self.repo, capture_output=True, text=True, env=env, timeout=120)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('cf-build: done', r.stdout)
        self.assertTrue(os.path.isfile(os.path.join(self.repo, 'dist', 'assets', 'lobby', 'room.head.json')))

    def test_a_symbolic_link_fails(self):
        self.publish(room() + [entry('public/assets/lobby/evil', tarfile.SYMTYPE, link='/etc/passwd')])
        self.fails('has an entry that is not a file or a directory')

    def test_a_hard_link_fails(self):
        self.publish(room() + [entry('public/assets/lobby/evil', tarfile.LNKTYPE, link='public/assets/lobby/scene.json')])
        self.fails('has an entry that is not a file or a directory')

    def test_a_device_fails(self):
        self.publish(room() + [entry('public/assets/lobby/evil', tarfile.CHRTYPE)])
        self.fails('has an entry that is not a file or a directory')

    def test_a_path_out_of_public_assets_fails(self):
        self.publish(room() + [entry('public/evil', data=b'x')])
        self.fails('has a path out of public/assets/')

    def test_a_parent_directory_in_a_path_fails(self):
        self.publish(room() + [entry('public/assets/../evil', data=b'x')])
        self.fails('has a path out of public/assets/')

    def test_a_sum_file_with_two_lines_fails(self):
        digest = self.publish(room())
        self.publish(room(), f'{digest}  rooms.tar.gz\n{digest}  rooms.tar.gz\n')
        self.fails('is not one sha256sum line for rooms.tar.gz')

    def test_a_sum_file_with_a_second_line_and_no_last_newline_fails(self):
        digest = self.publish(room())
        self.publish(room(), f'{digest}  rooms.tar.gz\nx')
        self.fails('is not one sha256sum line for rooms.tar.gz')

    def test_a_sum_for_another_file_name_fails(self):
        digest = self.publish(room())
        self.publish(room(), f'{digest}  ../rooms.tar.gz\n')
        self.fails('is not one sha256sum line for rooms.tar.gz')

    def test_a_wrong_sum_fails(self):
        self.publish(room(), '0' * 64 + '  rooms.tar.gz\n')
        self.fails('does not have the SHA-256 in rooms.tar.gz.sha256')


if __name__ == '__main__':
    unittest.main()
