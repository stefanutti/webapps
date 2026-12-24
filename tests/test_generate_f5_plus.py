"""Check graph invariants and compatibility with the real HTML exporter."""
import collections
import importlib.util
import json
from pathlib import Path
import random
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'tools' / 'generate_f5_plus.py'


class GeneratorTests(unittest.TestCase):
    def module(self):
        self.assertTrue(SCRIPT.is_file(), 'Python generator has not been implemented')
        spec = importlib.util.spec_from_file_location('generate_f5_plus', SCRIPT)
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        return module

    def assert_closed_map(self, data):
        edges = collections.Counter()
        neighbors = collections.defaultdict(set)
        for face in data:
            self.assertGreaterEqual(len(face), 5)
            self.assertEqual(len({u for u, v in face}), len(face))
            for i, (u, v) in enumerate(face):
                self.assertIs(type(u), int)
                self.assertNotEqual(u, v)
                self.assertEqual(v, face[(i + 1) % len(face)][0])
                edges[u, v] += 1
                neighbors[u].add(v)
        for (u, v), count in edges.items():
            self.assertEqual(count, 1)
            self.assertEqual(edges[v, u], 1)
        self.assertTrue(all(len(adjacent) == 3 for adjacent in neighbors.values()))
        self.assertEqual(len(neighbors) - len(edges) // 2 + len(data), 2)
        self.assertEqual(sum(6 - len(face) for face in data), 12)
        visited, pending = set(), [next(iter(neighbors))]
        while pending:
            vertex = pending.pop()
            if vertex not in visited:
                visited.add(vertex)
                pending.extend(neighbors[vertex] - visited)
        self.assertEqual(visited, set(neighbors))

    @unittest.skipUnless(shutil.which('node'), 'Node is needed only for HTML parity tests')
    def test_matches_html_growth_closure_and_export(self):
        module = self.module()
        for target in (3, 30, 150):
            with self.subTest(target=target):
                rng = random.Random(target)
                draws = [rng.random() for _ in range(100000)]
                reference = subprocess.run(
                    ['node', str(ROOT / 'tests/waterworld-reference.js')],
                    input=json.dumps({'draws': draws, 'target': target}),
                    text=True, capture_output=True, check=True, timeout=30)
                expected = json.loads(reference.stdout)
                world = module.Waterworld(random_value=iter(draws).__next__)
                world.grow_to(target)
                self.assertEqual(world.export(), expected['before'])
                world.close()
                self.assertEqual(world.export(), expected['after'])
                self.assert_closed_map(world.export())

    def test_small_and_large_maps_are_closed(self):
        module = self.module()
        for target, seed in [(2, i) for i in range(10)] + [(7000, 42)]:
            with self.subTest(target=target, seed=seed):
                world = module.Waterworld(random_value=random.Random(seed).random)
                world.grow_to(target)
                self.assertEqual(len(world.export()), max(3, target))
                world.close()
                self.assert_closed_map(world.export())

    def test_cli_writes_one_compact_map_per_line_and_reproduces_seed(self):
        with tempfile.TemporaryDirectory() as directory:
            results = []
            for name in ('first.jsonl', 'second.jsonl'):
                output = Path(directory) / name
                process = subprocess.run(
                    [sys.executable, str(SCRIPT), '-n', '3', '-f', '30',
                     '--seed', '123', '-o', str(output)],
                    capture_output=True, text=True, timeout=30)
                self.assertEqual(process.returncode, 0, process.stderr)
                lines = output.read_text().splitlines()
                self.assertEqual(len(lines), 3)
                self.assertEqual(len(set(lines)), 3)
                for line in lines:
                    data = json.loads(line)
                    self.assertEqual(line, json.dumps(data, separators=(',', ':')))
                    self.assert_closed_map(data)
                results.append(lines)
            self.assertEqual(*results)

    def test_invalid_counts_do_not_create_output(self):
        self.module()
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'maps.jsonl'
            for flags in (['-n', '0', '-f', '30'], ['-n', '1', '-f', '1'],
                          ['-n', '-3', '-f', '30']):
                result = subprocess.run([sys.executable, str(SCRIPT), *flags, '-o', str(output)],
                                        capture_output=True, text=True)
                self.assertEqual(result.returncode, 2)
                self.assertFalse(output.exists())


if __name__ == '__main__':
    unittest.main()
