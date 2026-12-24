"""Read-only spherical translation check of adjacent rendered previews.

Usage: python scripts/inspect-furnished-bearings.py <preview-directory>
Requires optional OpenCV/NumPy, not app dependencies. Bearings are diagnostic,
not automatically applied: near-identical renders have no reliable translation.
"""
import json
import pathlib
import sys
import cv2
import numpy as np

root = pathlib.Path(sys.argv[1])
tour = json.loads(pathlib.Path('data/interior-furnished-v1/4bhk/tour.json').read_text())['panos']
heads = json.loads(pathlib.Path('data/interior-furnished-v1/render-heading-overrides.json').read_text())['4bhk']
sift = cv2.SIFT_create(nfeatures=8000)
features = []
for i, p in enumerate(tour):
    img = cv2.imread(str(root / f'4bhk-{i}-preview.jpg'), cv2.IMREAD_GRAYSCALE)
    h, w = img.shape
    kp, desc = sift.detectAndCompute(img, None)
    xy = np.array([k.pt for k in kp])
    yaw = (xy[:, 0] / w - .5) * 2 * np.pi + np.radians(heads.get(p['image_filename'], p['yaw']))
    pitch = (.5 - xy[:, 1] / h) * np.pi
    rays = np.column_stack([np.cos(pitch)*np.cos(yaw), np.cos(pitch)*np.sin(yaw), np.sin(pitch)])
    features.append((rays, desc))

branches = {2: (1, 1), 3: (1, 2), 4: (1, 3), 5: (1, 0), 6: (5, 1)}
edges = [(i-1 if p['camera'] == tour[i-1]['camera'] else next(k for k, n in enumerate(tour) if (n['camera'], n['localFrame']) == branches[p['camera']]), i) for i, p in enumerate(tour[1:], 1)]
# Shared corridor positions visible in both camera branches.
edges += [(9, 12), (19, 17)]
for j, i in edges:
    p = tour[i]
    a, b = features[j], features[i]
    good = [m for m, n in cv2.BFMatcher().knnMatch(a[1], b[1], k=2) if m.distance < .65*n.distance]
    ra = np.array([a[0][m.queryIdx] for m in good])
    rb = np.array([b[0][m.trainIdx] for m in good])
    parallax = np.degrees(np.arccos(np.clip((ra*rb).sum(axis=1), -1, 1)))
    normals = np.cross(ra, rb)[:, :2]
    useful = (np.linalg.norm(normals, axis=1) > .005) & (parallax > 1)
    if useful.sum() < 12:
        print(j, i, 'INSUFFICIENT TRANSLATION MATCHES', len(good), 'median parallax', round(float(np.median(parallax)), 2), flush=True)
        continue
    normals = normals[useful]
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    candidates = np.column_stack([normals[:, 1], -normals[:, 0]])
    scores = (np.abs(normals @ candidates.T) < .025).sum(axis=0)
    chosen = candidates[np.argmax(scores)]
    inliers = np.abs(normals @ chosen) < .025
    _, _, vt = np.linalg.svd(normals[inliers], full_matrices=False)
    t = np.append(vt[-1], 0)
    depths = [np.linalg.lstsq(np.column_stack([x, -y]), t, rcond=None)[0] for x, y in zip(ra[useful][inliers], rb[useful][inliers])]
    if np.median(depths) < 0:
        t = -t
    world = np.degrees(np.arctan2(t[1], t[0]))
    from_yaw = (world-heads.get(tour[j]['image_filename'], tour[j]['yaw'])+180)%360-180
    to_yaw = (world+180-heads.get(p['image_filename'], p['yaw'])+180)%360-180
    print(j, i, 'yaw', round(float(from_yaw), 1), 'return', round(float(to_yaw), 1), 'inliers', int(inliers.sum()), '/', len(good), 'parallax', round(float(np.median(parallax)), 2), flush=True)
