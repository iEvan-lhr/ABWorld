"""Bake the local MakeHuman HM08 topology and sparse targets onto the ABWorld player rig.

Usage: python tools/bake-portrait.py <cache> <hm08.obj> <young-skin.png> <mature-skin.png> <brow.png>
Requires Pillow. The target cache is content verified against the pinned upstream git tree.
"""

import base64, concurrent.futures, gzip, hashlib, json, math, struct, subprocess, sys, time, urllib.request
from collections import defaultdict
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public" / "洛阳漫游资源"
COMMIT = "a8bc2d54ff0ac92e78ff71431b1023eda42bf482"
BASE = f"https://raw.githubusercontent.com/makehumancommunity/makehuman/{COMMIT}/makehuman/data/"
# Negative/positive controls, optional bilateral expansion, strength in the upstream target unit.
CATALOG = json.loads(
    (ROOT / "backend/character/portrait-v1.json").read_text(encoding="utf8")
)
AB = dict(Float32Array="f", Uint16Array="H", Uint32Array="I", Uint8Array="B")


def git_hash(data):
    return hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()


def fetch(url):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(
                urllib.request.Request(
                    url, headers={"User-Agent": "ABWorld-portrait-baker"}
                ),
                timeout=25,
            ) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


def source_targets(cache):
    tree = cache / "git-tree.json"
    cache.mkdir(parents=True, exist_ok=True)
    if not tree.exists():
        tree.write_bytes(
            fetch(
                f"https://api.github.com/repos/makehumancommunity/makehuman/git/trees/{COMMIT}?recursive=1"
            )
        )
    index = json.loads(tree.read_text(encoding="utf8"))
    if index["sha"] != COMMIT or index.get("truncated"):
        raise ValueError("Expected the complete pinned upstream git tree")
    hashes = {item["path"]: item["sha"] for item in index["tree"]}

    def load(name):
        key = "targets/" + name + ".target"
        if name.startswith("local/"):
            path = ROOT / "backend" / "character" / (name + ".target")
            if not path.is_file():
                raise FileNotFoundError(path)
        else:
            path = cache / (name + ".target")
        if not name.startswith("local/") and (
            not path.exists()
            or git_hash(path.read_bytes()) != hashes["makehuman/data/" + key]
        ):
            data = fetch(BASE + key)
            if git_hash(data) != hashes["makehuman/data/" + key]:
                raise ValueError(key)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        delta = {}
        for line in path.read_text(encoding="utf8").splitlines():
            s = line.split()
            if s and not s[0].startswith("#"):
                delta[int(s[0])] = tuple(map(float, s[1:4]))
        return name, delta

    jobs = {}
    for trait, spec in (
        (k, v["target"])
        for group in CATALOG["regions"].values()
        for k, v in group.items()
        if "target" in v
    ):
        stem, neg, pos, gain = (
            spec[k] for k in ("stem", "negative", "positive", "gain")
        )
        for sign, suffix in [("-", neg), ("+", pos)]:
            names = (
                [stem.replace("$", side) + "-" + suffix for side in ("l", "r")]
                if "$" in stem
                else [stem + "-" + suffix]
            )
            jobs[trait + sign] = (names, gain)
    for gender in ["male", "female"]:
        jobs[gender] = (["macrodetails/asian-" + gender + "-young"], 0.68)
    names = set(n for group, _ in jobs.values() for n in group)
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        data = dict(pool.map(load, sorted(names)))
    return jobs, data


def read_obj(path):
    xyz = []
    uvs = []
    polys = defaultdict(list)
    group = ""
    for line in path.read_text(encoding="utf8").splitlines():
        s = line.split()
        if not s:
            continue
        if s[0] == "v":
            xyz.append(tuple(map(float, s[1:4])))
        elif s[0] == "vt":
            uvs.append(tuple(map(float, s[1:3])))
        elif s[0] == "g":
            group = s[1]
        elif s[0] == "f":
            polys[group].append(
                [tuple(int(i) - 1 for i in ref.split("/")[:2]) for ref in s[1:]]
            )
    return xyz, uvs, polys


def read_stream(a):
    return list(struct.iter_unpack("<" + AB[a[0]] * a[1], base64.b64decode(a[2])))


def pack(rows, kind, count):
    return [
        kind,
        count,
        base64.b64encode(
            b"".join(struct.pack("<" + AB[kind] * count, *r) for r in rows)
        ).decode(),
        False,
    ]


def smooth(v):
    v = min(1, max(0, v))
    return v * v * (3 - 2 * v)


def rigpoint(x, y, z):
    return (
        x * 10.44,
        166.71 + (y - 7.284) * 10.40,
        12.96 + (z - 1.245) * 10.25 - 2.0 * (1 - smooth((z + 0.37) / 0.95)),
    )


def head_polygons(polys, xyz):
    return [
        poly
        for poly in polys["body"]
        if all(xyz[i][1] >= 5.35 and abs(xyz[i][0]) <= 1.34 for i, _ in poly)
    ]


def make_atlases(outdir, young, mature, brows, head, uvs):
    # Select only the head, neck and inner mouth islands from the original UV layout.
    # Keep padded island edges before generating mipmaps, including the neck seam.
    size = 1536
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    for face in head:
        draw.polygon(
            [(round(uvs[t][0] * size), round((1 - uvs[t][1]) * size)) for _, t in face],
            fill=255,
        )
    mask = mask.filter(ImageFilter.MaxFilter(9))

    def select(path):
        source = (
            Image.open(path)
            .convert("RGB")
            .resize((size, size), Image.Resampling.LANCZOS)
        )
        return Image.composite(
            source, Image.new("RGB", source.size, (204, 165, 140)), mask
        )

    y, m = select(young), select(mature)
    outdir.mkdir(parents=True, exist_ok=True)
    for name, img in [
        ("soft", Image.blend(y, m, 0.08)),
        ("defined", Image.blend(y, m, 0.62)),
    ]:
        img.save(outdir / (name + ".webp"), quality=91, method=6)
    alpha = Image.open(brows).convert("RGBA").getchannel("A")
    top = alpha.crop((0, 0, alpha.width, alpha.height // 2))
    box = top.getbbox()
    top = top.crop(box).resize((384, 80), Image.Resampling.LANCZOS)
    pad = Image.new("L", (392, 88), 0)
    pad.paste(top, (4, 4))
    pad.save(outdir / "brow.webp", lossless=True, method=6)


def build(level, xyz, uvs, polys, jobs, data):
    old = json.loads(
        gzip.decompress(
            base64.b64decode(
                (ASSETS / level / "3.js").read_text(encoding="utf8").split("'")[3]
            )
        )
    )
    src = old["body"]["attrs"]
    pts = read_stream(src["POSITION"])
    joints = read_stream(src["JOINTS_0"])
    ws = read_stream(src["WEIGHTS_0"])
    ix = [i for (i,) in read_stream(old["body"]["indices"])]
    positions = []
    uv = []
    jids = []
    weights = []
    layers = []
    sources = []
    tri = []

    def add(p, tex, layer, refs, j=(1, 0, 0, 0), w=(1.0, 0.0, 0.0, 0.0)):
        i = len(positions)
        positions.append(p)
        uv.append(tex)
        layers.append((layer,))
        sources.append(refs)
        jids.append(j)
        weights.append(w)
        return i

    hand = {}
    for k in range(0, old["groups"][0][1], 3):
        vert = ix[k : k + 3]
        if not all(abs(pts[i][0]) > 22 and pts[i][1] < 125 for i in vert):
            continue
        for i in vert:
            if i not in hand:
                hand[i] = add(pts[i], (0, 0), 0, [], joints[i], ws[i])
            tri.append(hand[i])
    unique = {}
    for poly in head_polygons(polys, xyz):
        face = []
        for i, t in poly:
            key = i, t
            if key not in unique:
                x, y, z = rigpoint(*xyz[i])
                w = smooth((y - 149.5) / 4.0)
                radial = math.hypot(x / 5.15, (z - 1.65) / 4.7)
                taper = (1 - smooth((y - 150.8) / 3.0)) * (1 - 1 / max(1, radial))
                unique[key] = add(
                    (x * (1 - taper), y, 1.65 + (z - 1.65) * (1 - taper)),
                    uvs[t],
                    2,
                    [(i, 1)],
                    (1, 0, 0, 0),
                    (w, 1 - w, 0, 0),
                )
            face.append(unique[key])
        for j in range(1, len(face) - 1):
            tri.extend((face[0], face[j], face[j + 1]))
    # Weighted helper vertices move the entire eyeball with its own eyelids and socket.
    eye_helpers = []
    for side, sign in [("l", 1), ("r", -1)]:
        h = sorted(set(i for poly in polys["helper-" + side + "-eye"] for i, _ in poly))
        eye_helpers += h
        rows, cols = (16, 32) if level == "people" else (9, 18)
        start = len(positions)
        for j in range(rows + 1):
            pitch = (j / rows - 0.5) * math.pi
            for k in range(cols + 1):
                angle = k / cols * 2 * math.pi
                x = sign * 0.30775 + 0.149 * math.sin(angle) * math.cos(pitch)
                y = 7.284 + 0.149 * math.sin(pitch)
                z = 1.245 + 0.154 * math.cos(angle) * math.cos(pitch)
                distances = sorted(
                    (sum((a - b) ** 2 for a, b in zip(xyz[i], (x, y, z))), i) for i in h
                )[:4]
                blend = [1 / max(1e-7, d) for d, _ in distances]
                total = sum(blend)
                add(
                    rigpoint(x, y, z),
                    (0, 0),
                    1,
                    [(i, b / total) for (_, i), b in zip(distances, blend)],
                )
        for j in range(rows):
            for k in range(cols):
                n = start + j * (cols + 1) + k
                tri.extend((n, n + 1, n + cols + 1, n + 1, n + cols + 2, n + cols + 1))
    if level == "people-low":
        result = subprocess.run(
            ["node", str(ROOT / "tools/simplify-portrait.mjs")],
            input=json.dumps(
                dict(positions=positions, uv=uv, layers=layers, triangles=tri)
            ),
            text=True,
            capture_output=True,
            check=True,
        )
        tri = json.loads(result.stdout)
        used = sorted(set(tri))
        remap = {old: new for new, old in enumerate(used)}
        tri = [remap[i] for i in tri]
        positions, uv, jids, weights, layers, sources = (
            [array[i] for i in used]
            for array in (positions, uv, jids, weights, layers, sources)
        )
    targets = {}
    zero = (0.0, 0.0, 0.0)
    for name, (names, gain) in jobs.items():
        maps = [data[n] for n in names]
        recs = []
        macro = name in ("male", "female")
        offset = [0.0, 0.0, 0.0]
        if macro:
            for axis in (1, 2):
                offset[axis] = sum(
                    maps[0].get(i, zero)[axis] for i in eye_helpers
                ) / len(eye_helpers)
        for vertex, refs in enumerate(sources):
            if not refs:
                continue
            displacement = [0.0, 0.0, 0.0]
            for i, weight in refs:
                for target in maps:
                    d = target.get(i)
                    if d:
                        for k in range(3):
                            displacement[k] += weight * d[k]
            # Anchor the neck and attenuate large cranial changes under the fitted wardrobe.
            y = positions[vertex][1]
            factor = (
                gain
                * smooth((y - 149) / 5)
                * (1 - 0.72 * smooth((y - 171) / 7) if macro else 1)
            )
            ds = [
                round((v - o) * scale * factor * 1000)
                for v, o, scale in zip(displacement, offset, (10.44, 10.40, 10.25))
            ]
            if any(ds):
                recs.append(struct.pack("<Hhhh", vertex, *ds))
        if not recs:
            raise ValueError("No vertex deltas for " + name)
        targets[name] = base64.b64encode(b"".join(recs)).decode()
    attrs = {
        "POSITION": pack(positions, "Float32Array", 3),
        "TEXCOORD_0": pack(uv, "Float32Array", 2),
        "COLOR_0": pack([(255, 255, 255)] * len(positions), "Uint8Array", 3),
        "JOINTS_0": pack(jids, "Uint16Array", 4),
        "WEIGHTS_0": pack(weights, "Float32Array", 4),
        "PORTRAIT_LAYER": pack(layers, "Uint8Array", 1),
    }
    attrs["COLOR_0"][3] = True
    packet = {
        "body": {
            "attrs": attrs,
            "indices": pack([(i,) for i in tri], "Uint16Array", 1),
        },
        "cycles": old["cycles"],
        "groups": [[0, len(tri), 0]],
        "portrait": {
            "version": CATALOG["morphVersion"],
            "vertexCount": len(positions),
            "targets": targets,
        },
    }
    compressed = gzip.compress(
        json.dumps(packet, separators=(",", ":")).encode(), compresslevel=7, mtime=0
    )
    (ASSETS / level / "player.js").write_text(
        "LuoyangChunk('"
        + level
        + "/player','"
        + base64.b64encode(compressed).decode()
        + "');",
        encoding="utf8",
    )
    print(
        level,
        len(positions),
        "vertices",
        len(tri) // 3,
        "triangles",
        len(targets),
        "target directions",
        len(compressed),
        "bytes",
    )


if __name__ == "__main__":
    cache, obj, young, mature, brows = map(Path, sys.argv[1:])
    if git_hash(obj.read_bytes()) != "d26635e9326e3cca30778fd7b9c00062b03cce09":
        raise ValueError("Expected the pinned HM08 OBJ")
    jobs, data = source_targets(cache)
    xyz, uvs, polys = read_obj(obj)
    make_atlases(
        ASSETS / "portrait", young, mature, brows, head_polygons(polys, xyz), uvs
    )
    for level in ["people", "people-low"]:
        build(level, xyz, uvs, polys, jobs, data)
    for name in ["soft", "defined", "brow"]:
        image = (ASSETS / "portrait" / (name + ".webp")).read_bytes()
        uri = "data:image/webp;base64," + base64.b64encode(image).decode("ascii")
        payload = base64.b64encode(
            gzip.compress(json.dumps({"uri": uri}).encode(), mtime=0)
        ).decode("ascii")
        (ASSETS / "images" / ("portrait-" + name + ".js")).write_text(
            f"LuoyangChunk('images/portrait-{name}','{payload}');", encoding="utf8"
        )
