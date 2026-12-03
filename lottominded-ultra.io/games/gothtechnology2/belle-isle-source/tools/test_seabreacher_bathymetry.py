import unittest
import tempfile
from pathlib import Path
import rasterio
import rasterio.shutil
from rasterio.transform import from_origin
import numpy as np
from affine import Affine
from pyproj import CRS, Transformer
from build_seabreacher_bathymetry import ORIGIN, world_to_lonlat, cell_windows, reduce_cells, merge_surveys, source_url, import_bag, horizontal_epsg, describe_bag


class BathymetryTest(unittest.TestCase):
    def test_world_origin_and_axes(self):
        self.assertEqual(world_to_lonlat(0, 0), ORIGIN)
        lon, lat = world_to_lonlat(100, 100)
        self.assertGreater(lon, ORIGIN[0])
        self.assertLess(lat, ORIGIN[1])

    def test_source_identity(self):
        self.assertIn('H13619_MB_50cm_LWD_1of1.bag', source_url('H13619'))
        with self.assertRaises(ValueError):
            source_url('unknown')

    def test_windows_enclose_projected_cell(self):
        tf = Transformer.from_crs(4326, 26917, always_xy=True, allow_ballpark=False)
        e, n = tf.transform(*ORIGIN)
        inv = ~Affine(.5, 0, e-20, 0, -.5, n+20)
        l,r,t,b = [int(v[0]) for v in cell_windows((0,0,1,1,5), tf, inv)]
        for x,z in [(0,0),(5,0),(0,5),(5,5),(2.5,2.5)]:
            col,row = inv * tf.transform(*world_to_lonlat(x,z))
            self.assertTrue(l < col < r and t < row < b)
        self.assertGreater(r-l, 10)

    def reduce(self, e, u, windows=([0],[2],[0],[2])):
        return reduce_cells(np.ma.array(e), np.ma.array(u), windows, (2,2), (0,0))[0]

    def test_minimum_depth_maximum_uncertainty(self):
        self.assertEqual(self.reduce([[-9.,-6.],[-8.,-7.]], [[.1,.2],[.4,.3]]), (6.,.4))

    def test_missing_elevation_or_uncertainty(self):
        e = np.ma.array([[-9.,-6.],[-8.,-7.]], mask=[[False,True],[False,False]])
        u = np.ma.array([[.1,.2],[.4,.3]])
        self.assertIsNone(self.reduce(e,u))
        self.assertIsNone(self.reduce(-np.ones((2,2))*8,np.ma.array(u, mask=[[False,True],[False,False]])))

    def test_bad_values_and_edges(self):
        u = np.ones((2,2))*.3
        for e in [np.array([[-9,np.nan],[-8,-7]]),np.array([[-9,0],[-8,-7]]),-np.ones((2,2))*.1]:
            self.assertIsNone(self.reduce(e,u))
        self.assertIsNone(self.reduce(-np.ones((2,2))*8,u,([-1],[2],[0],[2])))

    def test_real_bag_driver_synthetic_compound_crs(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            e,n = Transformer.from_crs(4326,26917,always_xy=True).transform(*ORIGIN)
            with rasterio.open(p/'fixture.tif','w',driver='GTiff',width=160,height=160,count=2,dtype='float32',crs='EPSG:26917',transform=from_origin(e-40,n+40,.5,.5),nodata=1e6) as ds:
                ds.write(np.full((160,160),-8,np.float32),1)
                ds.write(np.full((160,160),.25,np.float32),2)
            rasterio.shutil.copy(p/'fixture.tif',p/'fixture.bag',driver='BAG')
            self.assertEqual(import_bag(p/'fixture.bag',(0,0,1,1,5)),[(8.,.25)])

    def test_recognized_nad83_realizations_and_wrong_zone(self):
        self.assertEqual(horizontal_epsg(CRS.from_epsg(26917)),26917)
        self.assertEqual(horizontal_epsg(CRS.from_epsg(6346)),6346)
        for bad in (None,CRS.from_epsg(4326),CRS.from_epsg(32617),CRS.from_epsg(6345)):
            with self.assertRaises(ValueError): horizontal_epsg(bad)

    def test_nad83_2011_bag_uses_detected_crs_and_retains_metadata(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            e,n=Transformer.from_crs(4326,6346,always_xy=True).transform(*ORIGIN)
            with rasterio.open(p/'fixture.tif','w',driver='GTiff',width=160,height=160,count=2,dtype='float32',crs='EPSG:6346',transform=from_origin(e-40,n+40,.5,.5),nodata=1e6) as ds:
                ds.write(np.full((160,160),-8,np.float32),1)
                ds.write(np.full((160,160),.25,np.float32),2)
            rasterio.shutil.copy(p/'fixture.tif',p/'fixture.bag',driver='BAG')
            info=describe_bag(p/'fixture.bag')
            self.assertEqual(info['driver'],'BAG')
            self.assertEqual(info['count'],2)
            self.assertTrue(info['crsWkt'])
            provenance={}
            self.assertEqual(import_bag(p/'fixture.bag',(0,0,1,1,5),provenance),[(8.,.25)])
            self.assertEqual(provenance['horizontalEpsg'],6346)
            self.assertGreaterEqual(provenance['registrationPadM'],3)

    def test_wrong_zone_bag_rejected_without_remapping(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            with rasterio.open(p/'fixture.tif','w',driver='GTiff',width=20,height=20,count=2,dtype='float32',crs='EPSG:26916',transform=from_origin(800000,4700000,.5,.5),nodata=1e6) as ds:
                ds.write(np.full((20,20),-8,np.float32),1)
                ds.write(np.full((20,20),.25,np.float32),2)
            rasterio.shutil.copy(p/'fixture.tif',p/'fixture.bag',driver='BAG')
            with self.assertRaisesRegex(ValueError,'Unsupported BAG horizontal CRS'):
                import_bag(p/'fixture.bag',(0,0,1,1,5))

    def test_overlap_uses_conservative_complete_source(self):
        a=merge_surveys([[(8.,.3),None,None],[(9.,2.),(6.,.1),None]])
        self.assertEqual(a,[{'minDepth':9.,'uncertainty':2.,'source':1},{'minDepth':6.,'uncertainty':.1,'source':1},None])


if __name__ == '__main__':
    unittest.main()
