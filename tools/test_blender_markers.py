# Tests for the markers in blender/build_scene.py that the room scripts split on
import os
import re
import unittest

BLENDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "blender")
SPLIT = re.compile(r"\.split\('([^']+)'\)")


class BuildSceneMarkers(unittest.TestCase):
    def test_each_marker_occurs_once_and_in_order(self):
        with open(os.path.join(BLENDER, "build_scene.py"), encoding="utf-8") as f:
            kit = f.read()
        found = {}
        for name in sorted(os.listdir(BLENDER)):
            if name.startswith("room_") and name.endswith(".py"):
                with open(os.path.join(BLENDER, name), encoding="utf-8") as f:
                    for marker in SPLIT.findall(f.read()):
                        found.setdefault(marker, []).append(name)
        self.assertIn("_SHARED_KIT_END = True", found)
        for marker, users in found.items():
            self.assertEqual(kit.count(marker), 1, "%s, split on by %s" % (marker, ", ".join(users)))
        if "_OUTSIDE = True" in found:
            self.assertLess(kit.index("_OUTSIDE = True"), kit.index("_LIGHTS_CAMERA = True"))


if __name__ == "__main__":
    unittest.main()
