import tempfile, unittest, json
from pathlib import Path
import numpy as np
from PIL import Image
from workshop import build, verify, rectify, sha

class Workshop(unittest.TestCase):
    def test_build_repeat(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t); build(p/'a',256); build(p/'b',256)
            self.assertEqual(sha(p/'a/manifest.json'),sha(p/'b/manifest.json'))
            verify(p/'a'); (p/'a/red-brick/normal.png').write_bytes(b'bad')
            with self.assertRaises(AssertionError): verify(p/'a')
    def test_rectify_and_refuse(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t); photo=p/'photo.png'; r=p/'receipt.json'
            pixels=np.zeros((64,80,3),np.uint8); pixels[:,:,0]=np.arange(80); pixels[:,:,1]=np.arange(64)[:,None]; Image.fromarray(pixels).save(photo)
            m={'creator':'synthetic test','source':'local original','captureDate':'synthetic','rightsEvidence':'test generated array','license':'original','derivativeUseConfirmed':True,'sourceSha256':sha(photo)}
            q=[0,0,79,0,79,63,0,63]; r.write_text(json.dumps(m)); rectify(photo,r,q,80,64,p/'out')
            result=np.asarray(Image.open(p/'out/rectified-reference.png')); self.assertLessEqual(np.max(abs(result.astype(int)-pixels.astype(int))),1)
            for i,change in enumerate([{'source':'https://maps.google.com'},{'sourceSha256':'wrong'},{'license':'all-rights-reserved'},{'derivativeUseConfirmed':False}]):
                r.write_text(json.dumps({**m,**change})); dest=p/f'bad{i}'
                with self.assertRaises(ValueError): rectify(photo,r,q,80,64,dest)
                self.assertFalse(dest.exists())
            r.write_text(json.dumps(m));
            with self.assertRaises(ValueError): rectify(photo,r,[0,0,79,63,79,0,0,63],80,64,p/'badquad')
if __name__=='__main__': unittest.main()
