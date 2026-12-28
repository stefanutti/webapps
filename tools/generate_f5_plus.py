#!/usr/bin/env python3
"""Generate closed F5+ maps using the original Waterworld algorithm (in Git history).

Python 3.9+, standard library only. Each output line is exactly the compact
JSON structure exported by the HTML: faces as directed edge lists, ocean last.
The face threshold includes the ocean; closing can add further faces.
"""

import argparse
from collections import Counter
from dataclasses import dataclass, field
import json
import math
from pathlib import Path
import random
import sys
from typing import Callable, List, Optional


@dataclass(eq=False)
class Point:
    # Identity matters: shared graph vertices must keep the same export ID.
    x: float
    y: float


@dataclass(eq=False)
class Face:
    vertices: List[Point]
    coast_count: int = 1

    @property
    def n(self):
        return len(self.vertices)


@dataclass(eq=False)
class Edge:
    points: List[Point]
    face: Optional[Face] = None
    length: float = field(init=False)

    def __post_init__(self):
        self.length = sum(distance(a, b) for a, b in zip(self.points, self.points[1:]))

    @property
    def a(self):
        return self.points[0]

    @property
    def b(self):
        return self.points[-1]


def distance(a, b):
    return math.hypot(a.x - b.x, a.y - b.y)


def sweep_of(points):
    sweep = 0.0
    previous = math.atan2(points[0].y, points[0].x)
    for point in points[1:]:
        angle = math.atan2(point.y, point.x)
        delta = angle - previous
        while delta > math.pi:
            delta -= 2 * math.pi
        while delta < -math.pi:
            delta += 2 * math.pi
        sweep += delta
        previous = angle
    return sweep


def insert_vertices(vertices, u, v, extra):
    for i, vertex in enumerate(vertices):
        if vertex is u and vertices[(i + 1) % len(vertices)] is v:
            vertices[i + 1:i + 1] = extra
            return
    raise RuntimeError('Split edge is missing from the face boundary')


class Waterworld:
    """Port of the HTML growth and default (maximize ocean) closure rules.

    Geometry is retained for arc splitting, weighted move selection and the
    degenerate-ray guard. Rendering, history and the sphere's display-radius
    limit are omitted: batch generation stops at the requested face threshold.
    """

    def __init__(self, random_value: Optional[Callable[[], float]] = None):
        self.random = random_value if random_value is not None else random.Random().random
        circle = [Point(50 * math.cos(-math.pi / 2 - 2 * math.pi * i / 48),
                        50 * math.sin(-math.pi / 2 - 2 * math.pi * i / 48))
                  for i in range(48)]
        seed = Face([circle[0]])
        self.faces = [seed]
        self.coast = [Edge(circle + [circle[0]], seed)]

    def split_on_arc(self, edge):
        """HTML longestArcRun + arcSplitT + splitPoly, preserving point identity."""
        points, length = edge.points, edge.length
        best = run = None
        position = 0.0
        previous_radius = math.hypot(points[0].x, points[0].y)
        for a, b in zip(points, points[1:]):
            step = distance(a, b)
            radius = math.hypot(b.x, b.y)
            if step > 0 and abs(radius - previous_radius) < 0.5 * step:
                if run is None:
                    run = [position, position]
                run[1] = position + step
            elif run is not None:
                if best is None or run[1] - run[0] > best[1] - best[0]:
                    best = run
                run = None
            position += step
            previous_radius = radius
        if run is not None and (best is None or run[1] - run[0] > best[1] - best[0]):
            best = run
        draw = (self.random() + self.random()) / 2
        if best is None:
            margin = min(0.4, 24 / length)
            t = margin + draw * (1 - 2 * margin)
        else:
            width = best[1] - best[0]
            margin = min(24, 0.4 * width)
            t = (best[0] + margin + draw * (width - 2 * margin)) / length
        cut = length * t
        position = 0.0
        for i in range(1, len(points)):
            a, b = points[i - 1:i + 1]
            step = distance(a, b)
            if position + step >= cut or i == len(points) - 1:
                ratio = min(1, max(0, (cut - position) / step)) if step else 0
                p = Point(a.x + (b.x - a.x) * ratio, a.y + (b.y - a.y) * ratio)
                return p, Edge(points[:i] + [p], edge.face), Edge([p] + points[i:], edge.face)
            position += step
        raise RuntimeError('Cannot split an empty edge')

    @staticmethod
    def shell_border(p, q, boundary, face):
        radius = max(math.hypot(pt.x, pt.y) for pt in boundary) + 3
        angle = math.atan2(p.y, p.x)
        sweep = sweep_of(boundary)
        end_angle = angle + sweep
        points = [p]
        rp = math.hypot(p.x, p.y)
        count = max(1, math.ceil((radius - rp) / 12))
        ca, sa = math.cos(angle), math.sin(angle)
        for i in range(1, count + 1):
            r = rp + (radius - rp) * i / count
            points.append(Point(r * ca, r * sa))
        count = max(2, math.ceil(abs(sweep) * radius / 6))
        for i in range(1, count + 1):
            theta = angle + sweep * i / count
            points.append(Point(radius * math.cos(theta), radius * math.sin(theta)))
        rq = math.hypot(q.x, q.y)
        count = max(1, math.ceil((radius - rq) / 12))
        cb, sb = math.cos(end_angle), math.sin(end_angle)
        for i in range(1, count):
            r = radius - (radius - rq) * i / count
            points.append(Point(r * cb, r * sb))
        return Edge(points + [q], face)

    def first_move(self):
        face, edge = self.faces[0], self.coast[0]
        p, left, rest = self.split_on_arc(edge)
        q, middle, right = self.split_on_arc(rest)
        face.vertices = [p, q]
        new_face = Face([p, q])
        self.faces.append(new_face)
        self.coast = [Edge(right.points + left.points[1:], face),
                      self.shell_border(p, q, middle.points, new_face)]

    def pick_index(self):
        count = len(self.coast)
        best, score = int(self.random() * count), 1e9
        for _ in range(6):
            index = int(self.random() * count)
            n = self.coast[index].face.n
            candidate = (n if n < 5 else 9) + self.random()
            if candidate < score:
                best, score = index, candidate
        return best

    def sample_k(self):
        count = len(self.coast)
        average = sum(edge.length for edge in self.coast) / count
        if average > 34:
            weights = [(-1, .08), (0, .52), (1, .16), (2, .14), (3, .10)]
        elif average < 20:
            weights = [(0, .14), (1, .14), (2, .36), (3, .30), ('well', .06)]
        else:
            weights = [(-1, .04), (0, .34), (1, .18), (2, .24), (3, .17), ('well', .03)]
        draw, cumulative, pick = self.random(), 0.0, 0
        for k, probability in weights:
            cumulative += probability
            if draw <= cumulative:
                pick = k
                break
        if pick == 'well':
            return 5 + int(self.random() * 5) if count > 30 else 2
        return pick

    def wholes_of(self, index, k):
        return [self.coast[(index + step) % len(self.coast)] for step in range(1, k + 1)]

    @staticmethod
    def can_seal(wholes):
        counts = Counter(edge.face for edge in wholes)
        return all(count != face.coast_count or face.n >= 5 for face, count in counts.items())

    @staticmethod
    def buried_boundary(left_remainder, wholes, right_remainder):
        boundary = list(left_remainder.points)
        for edge in wholes:
            boundary.extend(edge.points[1:])
        boundary.extend(right_remainder.points[1:])
        return boundary

    def standard_move(self, index, k, splits=None):
        count = len(self.coast)
        j = (index + k + 1) % count
        e_p, e_q = self.coast[index], self.coast[j]
        wholes = self.wholes_of(index, k)
        if splits is None:
            splits = self.split_on_arc(e_p), self.split_on_arc(e_q)
        (p, left, inner_left), (q, inner_right, right) = splits
        new_face = Face([p, q, e_q.a] + [edge.a for edge in reversed(wholes)])
        insert_vertices(e_p.face.vertices, e_p.a, e_p.b, [p])
        insert_vertices(e_q.face.vertices, e_q.a, e_q.b, [q])
        for face, buried in Counter(edge.face for edge in wholes).items():
            face.coast_count -= buried
        boundary = self.buried_boundary(inner_left, wholes, inner_right)
        outer = self.shell_border(p, q, boundary, new_face)
        self.faces.append(new_face)
        keep = [self.coast[(j + 1 + step) % count] for step in range(count - k - 2)]
        self.coast = [left, outer, right] + keep

    def do_move(self):
        count, k = len(self.coast), self.sample_k()
        if k == -1:
            index = self.pick_index()
            edge = self.coast[index]
            if edge.length < 24:
                return False
            p, left, rest = self.split_on_arc(edge)
            q, middle, right = self.split_on_arc(rest)
            if abs(sweep_of(middle.points)) < .05:
                return False
            new_face = Face([p, q])
            outer = self.shell_border(p, q, middle.points, new_face)
            self.faces.append(new_face)
            edge.face.coast_count += 1
            insert_vertices(edge.face.vertices, edge.a, edge.b, [p, q])
            self.coast[index:index + 1] = [left, outer, right]
            return True
        if k + 2 > count or count + 1 - k < 2:
            return False
        index = self.pick_index()
        wholes = self.wholes_of(index, k)
        if not self.can_seal(wholes):
            return False
        sp = self.split_on_arc(self.coast[index])
        sq = self.split_on_arc(self.coast[(index + k + 1) % count])
        boundary = self.buried_boundary(sp[2], wholes, sq[1])
        if abs(sweep_of(boundary)) < .05:
            return False
        self.standard_move(index, k, (sp, sq))
        return True

    def grow_to(self, face_count):
        if face_count < 2:
            raise ValueError('The face threshold must be at least 2 (including the ocean)')
        if len(self.faces) == 1:
            self.first_move()  # The bare seed must become a theta graph before closure.
        while len(self.faces) + 1 < face_count:
            for _ in range(40):
                if self.do_move():
                    break
            else:
                self.standard_move(self.pick_index(), 0)

    def promotion_move(self):
        """Return True when closed, otherwise perform one HTML endgame move."""
        count = len(self.coast)
        deficient = [i for i, edge in enumerate(self.coast) if edge.face.n < 5]
        points = sum(5 - face.n for face in {self.coast[i].face for i in deficient})
        shores = {edge.face for edge in self.coast}
        if points == 0 and count >= 5 and len(shores) >= 2:
            return True
        max_k = count - 3 - points
        if deficient and max_k >= 2:
            start = int(self.random() * len(deficient))
            for k in range(2, max_k + 1):
                for step in range(len(deficient)):
                    d = deficient[(start + step) % len(deficient)]
                    for index in (d, (d - k - 1 + count) % count):
                        if self.can_seal(self.wholes_of(index, k)):
                            self.standard_move(index, k)
                            return False
        if deficient and count >= 3:
            for index in deficient:
                if self.coast[(index + 2) % count].face.n < 5 and self.can_seal(self.wholes_of(index, 1)):
                    self.standard_move(index, 1)
                    return False
        index = max(range(count), key=lambda i: (
            int(self.coast[i].face.n < 5) + int(self.coast[(i + 1) % count].face.n < 5)))
        self.standard_move(index, 0)
        return False

    def close(self):
        if len(self.faces) == 1:
            self.first_move()
        while not self.promotion_move():
            pass

    def export(self):
        """HTML exportVerticesFile: creation order, first-seen IDs, ocean last."""
        ids = {}

        def id_for(vertex):
            if vertex not in ids:
                ids[vertex] = len(ids)
            return ids[vertex]

        def edges(vertices):
            return [[vertex, vertices[(i + 1) % len(vertices)]] for i, vertex in enumerate(vertices)]

        data = [edges([id_for(vertex) for vertex in face.vertices]) for face in self.faces]
        ocean = [id_for(edge.a) for edge in self.coast][::-1]
        data.append(edges(ocean))
        return data


def positive_int(value):
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError('must be a positive integer')
    return number


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('-n', '--number', type=positive_int, required=True, help='number of maps')
    parser.add_argument('-f', '--faces', type=positive_int, required=True,
                        help='face count (including ocean) at which to start closing; closure adds faces')
    parser.add_argument('-o', '--output', type=Path, default=Path('maps_f5_plus.jsonl'),
                        help='output file, one compact JSON map per line (default: %(default)s)')
    parser.add_argument('--seed', type=int, help='optional seed for reproducible batches')
    args = parser.parse_args(argv)
    if args.faces < 2:
        parser.error('--faces must be at least 2 (including the ocean)')
    rng = random.Random(args.seed)
    try:
        with args.output.open('w', encoding='utf-8', newline='\n') as output:
            for index in range(args.number):
                world = Waterworld(random_value=rng.random)
                world.grow_to(args.faces)
                world.close()
                data = world.export()
                output.write(json.dumps(data, separators=(',', ':')) + '\n')
                output.flush()
                print(f'Map {index + 1}/{args.number}: {len(data)} faces -> {args.output}', file=sys.stderr)
    except OSError as error:
        parser.exit(1, f'Cannot write maps: {error}\n')
    except KeyboardInterrupt:
        parser.exit(130, 'Interrupted; the output contains the maps already written.\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
