# Tests of the fixed lens image and its WebGL pixel order.
from hashlib import sha256
from pathlib import Path
import unittest

if __package__:
    from . import lens
else:
    import lens


class Lens(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pixels = lens.render()

    def test_matches_the_shader_readback(self):
        self.assertEqual(len(self.pixels), 512 * 288 * 3)
        self.assertEqual(sha256(self.pixels).hexdigest(), 'cacd902c47dbae341dfc39a24e0bfa8dc2edad9456c3b6832f82d623bfeee057')

    def test_checked_in_image_is_lossless_webp(self):
        data = lens.IMAGE.read_bytes()
        self.assertEqual(data[:4], b'RIFF')
        self.assertEqual(data[8:16], b'WEBPVP8L')
        self.assertEqual(data[20], 0x2f)
        size = int.from_bytes(data[21:25], 'little')
        self.assertEqual(((size & 0x3fff) + 1, ((size >> 14) & 0x3fff) + 1), (lens.WIDTH, lens.HEIGHT))

    def test_decoded_rgb_matches_the_generator(self):
        if not Path(lens.tool('dwebp')).is_file():
            self.skipTest('no dwebp')
        self.assertEqual(lens.decode(lens.IMAGE.read_bytes()), lens.HEADER + self.pixels)


if __name__ == '__main__':
    unittest.main()
