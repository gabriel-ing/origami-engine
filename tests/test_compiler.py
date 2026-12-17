import copy
import json
import unittest

from jsonschema import Draft202012Validator
from prototype.compiler import ROOT, SCHEMA, compile_lesson, read, unique


class CompilerTests(unittest.TestCase):
    def setUp(self):
        self.source = read(ROOT / 'examples/diagonals.instructions.json')

    def test_schema_and_draft_profile(self):
        Draft202012Validator.check_schema(SCHEMA)
        crane = read(ROOT / 'examples/crane.instructions.json')
        Draft202012Validator(SCHEMA).validate(crane)
        with self.assertRaisesRegex(ValueError, 'E_UNSUPPORTED_PROFILE'):
            compile_lesson(crane)
        crane.pop('profile')
        with self.assertRaisesRegex(ValueError, 'E_SCHEMA'):
            compile_lesson(crane)

    def test_reproducible_fixture_and_immutable_source(self):
        original = copy.deepcopy(self.source)
        result = compile_lesson(self.source)
        self.assertEqual(self.source, original)
        self.assertEqual(result, compile_lesson(self.source))
        self.assertEqual(json.dumps(result, indent=2, ensure_ascii=False) + '\n',
                         (ROOT / 'examples/diagonals.fold.json').read_text())

    def test_spec_example(self):
        block = (ROOT / 'SPEC.md').read_text().split('```json\n')[1].split('```')[0]
        self.assertEqual(self.source, json.loads(block))

    def test_turnover_changes_assignment_without_recolouring(self):
        result = compile_lesson(self.source)
        first, release, flip, second = result['geometry']['operations']
        self.assertEqual('B', result['metadata']['materialOutside'])
        self.assertEqual('valley', first['creases'][0]['assignment'])
        self.assertEqual('mountain', second['creases'][0]['assignment'])
        self.assertEqual(first['startPositionsMm'], flip['startPositionsMm'])
        self.assertEqual(first['endLayerHint'], release['startLayerHint'])
        self.assertEqual(first['angleDeg'], -release['angleDeg'])
        self.assertEqual([], result['instructions']['steps'][1]['runs'])

    def test_all_corners_and_directions(self):
        for start, end in [('nw', 'se'), ('ne', 'sw'), ('se', 'nw'), ('sw', 'ne')]:
            for direction, rank in [('valley', 1), ('mountain', -1)]:
                with self.subTest(start=start, direction=direction):
                    doc = copy.deepcopy(self.source)
                    doc['sheet']['up'] = 'outside'
                    doc['steps'][0].update({'from': start, 'to': end, 'direction': direction})
                    result = compile_lesson(doc)
                    self.assertEqual('A', result['metadata']['materialOutside'])
                    op = result['geometry']['operations'][0]
                    self.assertCountEqual(op['endLayerHint']['ranks'], [rank, rank, 0, 0])

    def test_bad_input(self):
        for index, change, code in [
            (0, {'from': 'se'}, 'E_COINCIDENT'),
            (1, {'id': 'first'}, 'E_ID'),
            (2, {'of': 'unknown'}, 'E_UNDO'),
            (0, {'to': 'sw'}, 'E_SUBSET'),
            (1, {'durationMs': 1500}, 'E_SCHEMA'),
            (0, {'layres': 'all'}, 'E_SCHEMA'),
            (3, {'axis': 'z'}, 'E_SCHEMA'),
            (0, {'direction': 'up'}, 'E_SCHEMA')
        ]:
            with self.subTest(change=change):
                doc = copy.deepcopy(self.source)
                doc['steps'][index].update(change)
                with self.assertRaisesRegex(ValueError, code):
                    compile_lesson(doc)
        with self.assertRaisesRegex(ValueError, 'E_SCHEMA'):
            json.loads('{"op":"fold","op":"turnOver"}', object_pairs_hook=unique)


if __name__ == '__main__':
    unittest.main()
