/* Grid service: turns level JSON into a queryable world —
   cell lookup, stand heights, movement rules, BFS pathfinding.
   The engine and every level speak only through this contract. */

export const DIRS = { "+x": [1, 0], "-x": [-1, 0], "+z": [0, 1], "-z": [0, -1] };

export class Grid {
  constructor(data) {
    this.size = data.size;
    this.start = data.start;
    this.goal = data.goal;
    this.water = data.water || null;
    this.cells = [];
    for (let x = 0; x < this.size; x++) {
      this.cells[x] = [];
      for (let z = 0; z < this.size; z++)
        this.cells[x][z] = { ...(data.default || { h: 1, top: "stone" }) };
    }
    for (const o of data.cells || []) {
      const props = { ...o };
      delete props.at;
      delete props.rect;
      if (o.at) {
        this.cells[o.at[0]][o.at[1]] = props;
      } else if (o.rect) {
        const [x0, z0, x1, z1] = o.rect;
        for (let x = x0; x <= x1; x++)
          for (let z = z0; z <= z1; z++) this.cells[x][z] = { ...props };
      }
    }
  }

  cellAt(x, z) {
    return x >= 0 && x < this.size && z >= 0 && z < this.size
      ? this.cells[x][z] : null;
  }

  standY(x, z) {
    const c = this.cellAt(x, z);
    return c.stair ? c.h - 0.5 : c.h;
  }

  inWater(x, z) {
    if (!this.water) return false;
    const [x0, z0, x1, z1] = this.water.rect;
    return x >= x0 && x <= x1 && z >= z0 && z <= z1;
  }

  canStep(ax, az, bx, bz) {
    const a = this.cellAt(ax, az), b = this.cellAt(bx, bz);
    if (!a || !b || a.blocked || b.blocked) return false;
    const dx = bx - ax, dz = bz - az;
    // stairs connect ONLY along their slope axis — never sideways
    const parallel = (cell) => {
      if (!cell.stair) return true;
      const [sx, sz] = DIRS[cell.stair];
      return (dx === sx && dz === sz) || (dx === -sx && dz === -sz);
    };
    if (!parallel(a) || !parallel(b)) return false;
    const alongAscent = (cell) =>
      dx === DIRS[cell.stair][0] && dz === DIRS[cell.stair][1];
    // height at which we leave a / arrive at b, given the move direction:
    // a stair's low end sits at h-1, its high end at h
    const exitH = a.stair ? (alongAscent(a) ? a.h : a.h - 1) : a.h;
    const enterH = b.stair ? (alongAscent(b) ? b.h - 1 : b.h) : b.h;
    return exitH === enterH;
  }

  findPath(from, to) {
    if (from.x === to.x && from.z === to.z) return [{ ...from }];
    const key = (x, z) => x + "," + z;
    const prev = new Map([[key(from.x, from.z), null]]);
    const queue = [from];
    while (queue.length) {
      const cur = queue.shift();
      if (cur.x === to.x && cur.z === to.z) {
        const out = [];
        let node = cur;
        while (node) {
          out.unshift(node);
          node = prev.get(key(node.x, node.z));
        }
        return out;
      }
      for (const [dx, dz] of Object.values(DIRS)) {
        const nx = cur.x + dx, nz = cur.z + dz;
        if (!this.cellAt(nx, nz) || prev.has(key(nx, nz))) continue;
        if (!this.canStep(cur.x, cur.z, nx, nz)) continue;
        prev.set(key(nx, nz), cur);
        queue.push({ x: nx, z: nz });
      }
    }
    return null;
  }
}
