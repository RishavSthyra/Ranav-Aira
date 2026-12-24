"""Read-only spherical feature matching to diagnose relative render headings.
Usage: python inspect-furnished-heading.py <preview-directory>
Needs numpy and OpenCV. No source images or metadata are modified.
"""
import sys, json, pathlib
import numpy as np
import cv2

root = pathlib.Path(sys.argv[1])
rng = np.random.default_rng(42)
sift = cv2.SIFT_create(nfeatures=6000)

def features(file):
    img = cv2.imread(str(file), cv2.IMREAD_GRAYSCALE)
    h,w = img.shape
    kp,desc = sift.detectAndCompute(img,None)
    xy=np.array([k.pt for k in kp])
    theta=(xy[:,0]/w-.5)*2*np.pi
    phi=(.5-xy[:,1]/h)*np.pi
    return theta,phi,desc

def rotation(a,b):
    matches=cv2.BFMatcher().knnMatch(a[2],b[2],k=2)
    good=[m for m,n in matches if m.distance < .7*n.distance]
    t1=np.array([a[0][m.queryIdx] for m in good]); p1=np.array([a[1][m.queryIdx] for m in good])
    t2=np.array([b[0][m.trainIdx] for m in good]); p2=np.array([b[1][m.trainIdx] for m in good])
    c1=np.cos(p1)*np.sin(p2); c2=np.sin(p1)*np.cos(p2)
    mat=np.column_stack([c1*np.sin(t1),-c1*np.cos(t1),-c2*np.sin(t2),-c2*np.cos(t2)])
    mat/=np.maximum(np.linalg.norm(mat,axis=1,keepdims=True),1e-8)
    best=None; bestn=0
    for _ in range(1800):
        _,_,vt=np.linalg.svd(mat[rng.choice(len(mat),4,replace=False)])
        v=vt[-1]; n1=np.linalg.norm(v[:2]); n2=np.linalg.norm(v[2:])
        if min(n1,n2)<.1 or abs(n1-n2)>.12: continue
        v[:2]/=n1; v[2:]/=n2
        mask=np.abs(mat@v)<.012
        if mask.sum()>bestn: bestn=mask.sum(); best=mask
    if best is None: return None
    _,_,vt=np.linalg.svd(mat[best]); v=vt[-1]
    delta=np.degrees(np.arctan2(v[1],v[0])+np.arctan2(v[3],v[2]))
    return round((delta+180)%360-180,2),int(bestn),len(good)

for id,branches in [('3-5bhk',{2:(1,1),3:(1,1),4:(1,1),5:(1,2)}),('4bhk',{2:(1,1),3:(1,2),4:(1,3),5:(1,0),6:(5,1)})]:
    panos=json.loads(pathlib.Path(f'data/interior-furnished-v1/{id}/tour.json').read_text())['panos']
    feat=[features(root/f'{id}-{i}-preview.jpg') for i in range(len(panos))]
    if '--cross' in sys.argv:
        if id == '4bhk':
            for j,i in [(0,6),(0,9),(0,16),(15,1),(16,1),(6,15),(2,6),(3,5),(12,4),(12,5)]:
                print('CROSS',id,j,i,rotation(feat[j],feat[i]),flush=True)
        continue
    heads=[panos[0]['yaw']]
    for i,p in enumerate(panos[1:],1):
        j=i-1 if p['camera']==panos[i-1]['camera'] else next(k for k,n in enumerate(panos) if (n['camera'],n['localFrame'])==branches[p['camera']])
        result=rotation(feat[j],feat[i])
        if not result: raise ValueError((id,j,i))
        head=(heads[j]+result[0]+180)%360-180
        heads.append(head)
        print(id,j,i,'relative',result,'heading',round(head,2),'export',p['yaw'],flush=True)
    print('HEADINGS',id,heads,flush=True)
