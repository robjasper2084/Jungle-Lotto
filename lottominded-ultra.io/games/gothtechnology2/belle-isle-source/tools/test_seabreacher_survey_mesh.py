import unittest
from build_seabreacher_survey_mesh import build_review


class MeshTest(unittest.TestCase):
    def pack(self):
        return {'schema':1,'coordinateFrame':'belle-map-xz-metres','verticalFrame':'depth-below-local-game-water','cols':3,'rows':1,'originX':100,'originZ':200,'cellSize':5,'cells':[{'minDepth':8,'uncertainty':.25},None,{'minDepth':6,'uncertainty':.5}]}

    def test_gap_remains_unmeshed(self):
        obj,svg,r=build_review(self.pack())
        self.assertEqual(r,{'coveredCells':2,'vertices':8,'triangles':4,'unknownCells':1,'reviewOnly':True})
        self.assertIn('v 100.000 -7.749 200.000',obj)
        self.assertIn('v 110.000 -5.499 200.000',obj)
        self.assertNotIn('f 3 4 5',obj)
        self.assertIn('2/3 covered',svg)

    def test_invalid_cell_rejected(self):
        p=self.pack();p['cells'][0]['uncertainty']=9
        with self.assertRaises(ValueError):build_review(p)

    def test_empty_grid_has_no_geometry(self):
        p=self.pack();p['cells']=[None]*3
        obj,_,r=build_review(p)
        self.assertEqual(r['triangles'],0)
        self.assertFalse(any(s.startswith('f ') for s in obj.splitlines()))


if __name__=='__main__':
    unittest.main()
