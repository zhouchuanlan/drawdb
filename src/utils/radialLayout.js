import { tableFieldHeight } from "../data/constants";
import {
  getFieldRowCenterY,
  getRelatedFieldKeysByTable,
  getRelationshipFields,
  getTableHeight,
  getTableWidth,
} from "./utils";

const fullCircle = 2 * Math.PI;
const ringGap = 36;
const componentGap = 56;
const portLead = 16;

export function arrangeRadially({
  tables,
  relationships,
  areas = [],
  settings,
}) {
  const relatedFields = getRelatedFieldKeysByTable(relationships);
  const hiddenAreas = new Set(
    areas.filter((area) => area.hidden).map((area) => area.id),
  );
  const visible = tables.filter(
    (table) => !table.hidden && !hiddenAreas.has(table.areaId),
  );
  const rectangles = new Map(
    visible.map((table) => [
      table.id,
      {
        ...table,
        width: getTableWidth(table),
        height: getTableHeight(
          table,
          settings.showComments,
          relatedFields.get(table.id),
        ),
      },
    ]),
  );
  const links = new Map(
    visible
      .filter((table) => !table.locked)
      .map((table) => [table.id, new Map()]),
  );
  for (const { startTableId, endTableId } of relationships) {
    if (
      startTableId === endTableId ||
      !links.has(startTableId) ||
      !links.has(endTableId)
    )
      continue;
    const weight = 1 + (links.get(startTableId).get(endTableId) ?? 0);
    links.get(startTableId).set(endTableId, weight);
    links.get(endTableId).set(startTableId, weight);
  }

  const importance = (id) => {
    const neighbors = links.get(id);
    return (
      neighbors.size +
      [...neighbors.values()].reduce((sum, count) => sum + Math.log2(count), 0)
    );
  };
  const scores = new Map([...links.keys()].map((id) => [id, importance(id)]));
  const descendingScore = (first, second) =>
    scores.get(second) - scores.get(first);
  const remaining = new Set(links.keys());
  const components = [];
  while (remaining.size) {
    const ids = [remaining.values().next().value];
    remaining.delete(ids[0]);
    for (const id of ids) {
      for (const neighbor of links.get(id).keys()) {
        if (remaining.delete(neighbor)) ids.push(neighbor);
      }
    }
    const component = placeComponent(
      ids.sort(descendingScore),
      links,
      scores,
      rectangles,
    );
    components.push(component);
  }

  const footprint = components.reduce(
    (sum, { width, height }) =>
      sum + (width + componentGap) * (height + componentGap),
    0,
  );
  const rowWidth = Math.sqrt(footprint * 1.6);
  const lockedRight = visible.reduce(
    (right, table) =>
      table.locked
        ? Math.max(
            right,
            table.x + rectangles.get(table.id).width + componentGap,
          )
        : right,
    0,
  );
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  const positions = [];
  for (const component of components.sort(
    (a, b) => b.nodes.length - a.nodes.length,
  )) {
    if (x && x + component.width > rowWidth) {
      x = 0;
      y += rowHeight + componentGap;
      rowHeight = 0;
    }
    for (const node of component.nodes) {
      const position = {
        id: node.id,
        x: node.x + x + lockedRight,
        y: node.y + y,
      };
      positions.push(position);
      Object.assign(rectangles.get(node.id), position);
    }
    x += component.width + componentGap;
    rowHeight = Math.max(rowHeight, component.height);
  }

  return {
    tables: positions,
    areas: [],
    routes: routeRadialEdges(
      relationships,
      rectangles,
      links,
      relatedFields,
      settings.showComments,
    ),
  };
}

function getHopDistances(root, links) {
  const order = [root];
  const depth = new Map([[root, 0]]);
  for (const id of order) {
    for (const neighbor of links.get(id).keys()) {
      if (depth.has(neighbor)) continue;
      depth.set(neighbor, depth.get(id) + 1);
      order.push(neighbor);
    }
  }
  return depth;
}

function placeComponent(ids, links, scores, rectangles) {
  // Compare the strongest candidates by total foreign-key hops to the rest of
  // the component. This favors a table connecting several branches over a
  // table with many links concentrated in one branch.
  let depth;
  let lowestDistance = Infinity;
  for (const candidate of ids.slice(0, 12)) {
    const distances = getHopDistances(candidate, links);
    const totalDistance = [...distances.values()].reduce(
      (sum, value) => sum + value,
      0,
    );
    if (totalDistance < lowestDistance) {
      depth = distances;
      lowestDistance = totalDistance;
    }
  }
  const order = [...depth.keys()];
  const [root] = order;

  // Use the strongest relationship on a shortest path to choose each sector.
  const children = new Map(ids.map((id) => [id, []]));
  for (const id of order.slice(1)) {
    let parent;
    let bestWeight = -Infinity;
    for (const [neighbor, weight] of links.get(id)) {
      if (depth.get(neighbor) !== depth.get(id) - 1) continue;
      if (
        weight > bestWeight ||
        (weight === bestWeight && scores.get(neighbor) > scores.get(parent))
      ) {
        parent = neighbor;
        bestWeight = weight;
      }
    }
    children.get(parent).push(id);
  }
  const sectorSize = new Map();
  for (const id of order.slice().reverse()) {
    sectorSize.set(
      id,
      Math.max(
        1,
        children
          .get(id)
          .reduce((size, child) => size + sectorSize.get(child), 0),
      ),
    );
  }
  const sectors = new Map([[root, 0]]);
  const preferredAngle = new Map();
  const anglePerUnit = fullCircle / sectorSize.get(root);
  for (const id of order) {
    let nextSector = sectors.get(id);
    preferredAngle.set(
      id,
      (nextSector + sectorSize.get(id) / 2) * anglePerUnit - Math.PI / 2,
    );
    for (const child of children.get(id)) {
      sectors.set(child, nextSector);
      nextSector += sectorSize.get(child);
    }
  }

  const rings = new Map();
  for (const id of order.slice(1)) {
    const neighbors = links.get(id);
    const weakLeaf =
      neighbors.size === 1 && neighbors.values().next().value === 1;
    const ring = depth.get(id) + Number(weakLeaf);
    if (!rings.has(ring)) rings.set(ring, []);
    rings.get(ring).push(id);
  }
  const centers = [{ id: root, x: 0, y: 0 }];
  let radius = 0;
  for (const [, members] of [...rings].sort(([a], [b]) => a - b)) {
    members.sort((a, b) => preferredAngle.get(a) - preferredAngle.get(b));
    // Give each table its own share of the circumference. A single tall
    // table should not dictate the spacing of every pair on this ring.
    const spans = members.map((id) => {
      const { width, height } = rectangles.get(id);
      return Math.hypot(width, height) + ringGap;
    });
    const radiansPerUnit =
      fullCircle / spans.reduce((sum, span) => sum + span, 0);
    let cursor = 0;
    let sine = 0;
    let cosine = 0;
    const angles = members.map((id, index) => {
      const arc = spans[index] * radiansPerUnit;
      const angle = cursor + arc / 2;
      cursor += arc;
      const offset = preferredAngle.get(id) - angle;
      sine += Math.sin(offset);
      cosine += Math.cos(offset);
      return angle;
    });
    const rotation = Math.atan2(sine, cosine);
    const directions = members.map((id, index) => ({
      id,
      x: Math.cos(angles[index] + rotation),
      y: Math.sin(angles[index] + rotation),
    }));

    // Find the smallest radius that separates the actual table rectangles.
    // Same-ring pairs move together. Inner tables already have fixed centers.
    radius += ringGap;
    for (const [index, direction] of directions.entries()) {
      const table = rectangles.get(direction.id);
      for (let i = 0; i < index; i++) {
        const other = directions[i];
        const neighbor = rectangles.get(other.id);
        const dx = Math.abs(direction.x - other.x);
        const dy = Math.abs(direction.y - other.y);
        const horizontal = ((table.width + neighbor.width) / 2 + ringGap) / dx;
        const vertical = ((table.height + neighbor.height) / 2 + ringGap) / dy;
        radius = Math.max(radius, Math.min(horizontal, vertical));
      }
      for (const inner of centers) {
        const neighbor = rectangles.get(inner.id);
        const halfWidth = (table.width + neighbor.width) / 2 + ringGap;
        const halfHeight = (table.height + neighbor.height) / 2 + ringGap;
        const horizontal =
          (halfWidth + Math.sign(direction.x) * inner.x) /
          Math.abs(direction.x);
        const vertical =
          (halfHeight + Math.sign(direction.y) * inner.y) /
          Math.abs(direction.y);
        radius = Math.max(radius, Math.min(horizontal, vertical));
      }
    }
    for (const { id, x, y } of directions) {
      centers.push({ id, x: radius * x, y: radius * y });
    }
  }

  const nodes = centers.map(({ id, x, y }) => {
    const { width, height } = rectangles.get(id);
    return { id, x: x - width / 2, y: y - height / 2, width, height };
  });
  const minX = Math.min(...nodes.map((node) => node.x));
  const minY = Math.min(...nodes.map((node) => node.y));
  return {
    nodes: nodes.map(({ id, x, y }) => ({ id, x: x - minX, y: y - minY })),
    width: Math.max(...nodes.map((node) => node.x + node.width)) - minX,
    height: Math.max(...nodes.map((node) => node.y + node.height)) - minY,
  };
}

function crossesTable([startX, startY], [endX, endY], table) {
  let enter = 0;
  let exit = 1;
  for (const [start, end, min, max] of [
    [startX, endX, table.x, table.x + table.width],
    [startY, endY, table.y, table.y + table.height],
  ]) {
    const delta = end - start;
    if (delta === 0) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const near = (min - start) / delta;
    const far = (max - start) / delta;
    enter = Math.max(enter, Math.min(near, far));
    exit = Math.min(exit, Math.max(near, far));
    if (enter >= exit) return false;
  }
  return enter < exit;
}

function findDetour(from, to, obstacles) {
  const blockers = obstacles.filter((table) => crossesTable(from, to, table));
  if (!blockers.length) return [];

  // ponytail: try up to two corners near the direct path. A visibility graph
  // would be needed to guarantee routes across dense cyclic components.
  const corners = blockers.slice(0, 4).flatMap(({ x, y, width, height }) => [
    [x - portLead, y - portLead],
    [x - portLead, y + height + portLead],
    [x + width + portLead, y - portLead],
    [x + width + portLead, y + height + portLead],
  ]);
  corners.push([from[0], to[1]], [to[0], from[1]]);
  // Use the narrow channel between vertically stacked tables even when
  // their field ports are on opposite sides.
  for (const { y, height } of blockers.slice(0, 4)) {
    for (const lane of [y - portLead, y + height + portLead]) {
      if (lane > Math.min(from[1], to[1]) && lane < Math.max(from[1], to[1]))
        corners.push([from[0], lane], [to[0], lane]);
    }
  }
  const clear = (a, b) => !obstacles.some((table) => crossesTable(a, b, table));
  const length = ([a, b], [x, y]) => Math.hypot(a - x, b - y);
  let best = [];
  let shortest = Infinity;
  const exitCorners = corners.filter((corner) => clear(corner, to));
  for (const first of corners.filter((corner) => clear(from, corner))) {
    for (const last of exitCorners) {
      const distance =
        length(from, first) + length(first, last) + length(last, to);
      if (distance < shortest && clear(first, last)) {
        shortest = distance;
        best = first === last ? [first] : [first, last];
      }
    }
  }
  return best;
}

function routeRadialEdges(
  relationships,
  rectangles,
  links,
  relatedFields,
  showComments,
) {
  const obstacles = [...rectangles.values()];
  const portGroups = new Map();
  const rowSide = (table, fieldId, side) => {
    const rowY = getFieldRowCenterY(
      table,
      fieldId,
      relatedFields.get(table.id),
      showComments,
      true,
    );
    const x = side === -1 ? table.x : table.x + table.width;
    return { table, fieldId, rowY, side, x, y: table.y + rowY };
  };
  const lead = ({ x, y, side }) => [x + side * portLead, y];
  const separation = ([a, b], [x, y]) => Math.hypot(a - x, b - y);
  const attach = (endpoint, other) => {
    const key = JSON.stringify([
      endpoint.table.id,
      endpoint.fieldId,
      endpoint.side,
    ]);
    if (!portGroups.has(key)) portGroups.set(key, []);
    portGroups.get(key).push({ endpoint, other });
  };

  const edges = [];
  for (const relationship of relationships) {
    const { startTableId, endTableId } = relationship;
    const fields = getRelationshipFields(relationship);
    if (
      fields.length !== 1 ||
      startTableId === endTableId ||
      !links.has(startTableId) ||
      !links.has(endTableId)
    )
      continue;
    const [{ startFieldId, endFieldId }] = fields;
    const startTable = rectangles.get(startTableId);
    const endTable = rectangles.get(endTableId);
    let best;
    for (const side of [-1, 1]) {
      for (const oppositeSide of [-1, 1]) {
        const start = rowSide(startTable, startFieldId, side);
        const end = rowSide(endTable, endFieldId, oppositeSide);
        const from = lead(start);
        const to = lead(end);
        const crossings = obstacles.filter((table) =>
          crossesTable(from, to, table),
        ).length;
        const length = separation(from, to);
        if (
          !best ||
          crossings < best.crossings ||
          (crossings === best.crossings && length < best.length)
        ) {
          best = { start, end, crossings, length };
        }
      }
    }
    attach(best.start, best.end);
    attach(best.end, best.start);
    edges.push({ id: relationship.id, start: best.start, end: best.end });
  }
  for (const group of portGroups.values()) {
    group.sort((a, b) => a.other.y - b.other.y);
    const gap = Math.min(
      7,
      (tableFieldHeight - 8) / Math.max(group.length - 1, 1),
    );
    group.forEach(({ endpoint }, index) => {
      endpoint.y += (index - (group.length - 1) / 2) * gap;
      endpoint.crowded = group.length >= 5;
    });
  }

  const signature = ({ table, fieldId, rowY }) => [
    table.id,
    fieldId,
    table.x,
    table.y,
    table.width,
    rowY,
  ];
  const routes = new Map(
    edges.map(({ id, start, end }) => {
      const from = lead(start);
      const to = lead(end);
      const detour = findDetour(from, to, obstacles);
      return [
        id,
        {
          style: "radial",
          start: signature(start),
          end: signature(end),
          crowded: start.crowded || end.crowded,
          points: [[start.x, start.y], from, ...detour, to, [end.x, end.y]],
        },
      ];
    }),
  );
  // Composite keys, self references and locked endpoints use the regular
  // path renderer, but still follow radial label visibility.
  for (const relationship of relationships) {
    if (
      !routes.has(relationship.id) &&
      rectangles.has(relationship.startTableId) &&
      rectangles.has(relationship.endTableId) &&
      (links.has(relationship.startTableId) ||
        links.has(relationship.endTableId))
    )
      routes.set(relationship.id, { style: "radial" });
  }
  return routes;
}
