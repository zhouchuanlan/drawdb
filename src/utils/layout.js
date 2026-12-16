import { tableFieldHeight } from "../data/constants";
import { autoArrange } from "./autoArrange";
import { findContainingArea } from "./rect";
import { arrangeRadially } from "./radialLayout";
import {
  getFieldRowCenterY,
  getRelatedFieldKeysByTable,
  getRelationshipFields,
  getTableHeight,
  getTableWidth,
} from "./utils";

// Each engine takes { tables, relationships, areas, settings } and resolves to
// { tables: [{ id, x, y }], areas: [{ id, x, y, width, height }], routes? }. Every
// engine leaves locked tables where they are.
export const layoutEngines = [
  {
    id: "dagre_left_to_right",
    run: (diagram) => arrangeWithDagre(diagram, "LR"),
  },
  {
    id: "dagre_top_to_bottom",
    run: (diagram) => arrangeWithDagre(diagram, "TB"),
  },
  { id: "elk_layered", run: (diagram) => arrangeWithElkLayered(diagram) },
  { id: "elk_stress", run: (diagram) => arrangeWithElkStress(diagram) },
  { id: "by_subject_area", run: (diagram) => arrangeBySubjectArea(diagram) },
  {
    id: "elk_orthogonal",
    run: (diagram) => arrangeWithElkLayered(diagram, true),
  },
  { id: "radial", run: arrangeRadially },
];

export function runLayout(engineId, diagram) {
  const engine = layoutEngines.find((e) => e.id === engineId);
  if (!engine) throw new Error(`Unknown layout engine: ${engineId}`);
  return engine.run(diagram);
}

const tableSpacing = 60;
const layerSpacing = 110;
const disconnectedGroupSpacing = 80;
const areaPadding = 30;
const areaTitleHeight = 40;
const areaSpacing = 80;
const areaContentOffset = { x: areaPadding, y: areaTitleHeight };
const targetAspectRatio = 16 / 9;
const stressDesiredRelationshipLength = 320;
const overlapRemovalMaxPasses = 300;
const hubLeafThreshold = 12;

function arrangeWithDagre({ tables, relationships, settings }, direction) {
  return {
    tables: autoArrange(tables, relationships, settings, { direction }),
    areas: [],
  };
}

let elkLayoutEngine = null;
async function loadElkLayoutEngine() {
  if (!elkLayoutEngine) {
    const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
    elkLayoutEngine = new ELK();
  }
  return elkLayoutEngine;
}

function collectMovableTables(
  tables,
  relationships,
  settings,
  includeSelfLoops,
) {
  const movableTables = tables.filter((table) => !table.locked);
  const movableTableIds = new Set(movableTables.map((table) => table.id));
  const movableRelationships = relationships.filter(
    (relationship) =>
      (includeSelfLoops ||
        relationship.startTableId !== relationship.endTableId) &&
      movableTableIds.has(relationship.startTableId) &&
      movableTableIds.has(relationship.endTableId),
  );
  const relatedFieldKeysByTable = getRelatedFieldKeysByTable(relationships);
  const measureTable = (table) => ({
    width: getTableWidth(table),
    height: getTableHeight(
      table,
      settings.showComments,
      relatedFieldKeysByTable.get(table.id),
    ),
  });
  return {
    movableTables,
    movableRelationships,
    relatedFieldKeysByTable,
    measureTable,
  };
}

function readTablePositionsFromElk(elkResult) {
  return (elkResult.children ?? []).map((elkNode) => ({
    id: elkNode.tableId,
    x: Math.round(elkNode.x),
    y: Math.round(elkNode.y),
  }));
}

function getReversedLeafRelationships(tablesById, relationships) {
  const linksByTableId = new Map();
  for (const relationship of relationships) {
    const { startTableId, endTableId } = relationship;
    for (const tableId of new Set([startTableId, endTableId])) {
      if (!linksByTableId.has(tableId)) linksByTableId.set(tableId, []);
      linksByTableId.get(tableId).push(relationship);
    }
  }
  const reversed = new Set();
  for (const [tableId, links] of linksByTableId) {
    if (links.length < hubLeafThreshold) continue;
    const leaves = links
      .map((relationship) => {
        const incoming = relationship.endTableId === tableId;
        const leafId = incoming
          ? relationship.startTableId
          : relationship.endTableId;
        return { relationship, incoming, leafId };
      })
      .filter(
        ({ leafId }) =>
          leafId !== tableId && linksByTableId.get(leafId).length === 1,
      );
    if (leaves.length < hubLeafThreshold) continue;

    // Flip layout-only directions so leaves can occupy both sides of the hub.
    // The relationship and its rendered endpoints keep their original direction.
    const areaOf = ({ leafId }) => String(tablesById.get(leafId).areaId ?? "");
    leaves.sort((a, b) => areaOf(a).localeCompare(areaOf(b)));
    leaves.forEach(({ relationship, incoming }, index) => {
      const layoutIncoming = index < Math.ceil(leaves.length / 2);
      if (incoming !== layoutIncoming) reversed.add(relationship);
    });
  }
  return reversed;
}

async function arrangeWithElkLayered(
  { tables, relationships, areas = [], settings },
  routeEdges = false,
) {
  const hiddenAreas = new Set(
    routeEdges
      ? areas.filter((area) => area.hidden).map((area) => area.id)
      : [],
  );
  const layoutTables = routeEdges
    ? tables.filter((table) => !table.hidden && !hiddenAreas.has(table.areaId))
    : tables;
  const {
    movableTables,
    movableRelationships,
    relatedFieldKeysByTable,
    measureTable,
  } = collectMovableTables(layoutTables, relationships, settings, routeEdges);
  const tablesById = new Map(movableTables.map((table) => [table.id, table]));
  const reversedRelationships = routeEdges
    ? getReversedLeafRelationships(tablesById, movableRelationships)
    : new Set();

  // A relationship line ends on a field row, so we give every related field a
  // port on the left and right edges of its table. ELK then knows which row
  // each line leaves from when it orders the tables within a layer.
  const portsByTableId = new Map(
    movableTables.map((table) => [table.id, new Map()]),
  );
  const portGroups = new Map();
  const routeByEdgeId = new Map();
  const getOrCreatePort = (table, fieldId, side, edgeId) => {
    const groupId = `${table.id}:${fieldId}:${side}`;
    const portId = routeEdges ? `${edgeId}:${side}` : groupId;
    const tablePorts = portsByTableId.get(table.id);
    if (!tablePorts.has(portId)) {
      const rowY = getFieldRowCenterY(
        table,
        fieldId,
        relatedFieldKeysByTable.get(table.id),
        settings.showComments,
        routeEdges,
      );
      const port = {
        id: portId,
        width: routeEdges ? 0 : 1,
        height: routeEdges ? 0 : 1,
        x: side === "WEST" ? (routeEdges ? 0 : -1) : measureTable(table).width,
        y: rowY,
        layoutOptions: { "elk.port.side": side },
      };
      tablePorts.set(portId, port);
      if (routeEdges) {
        if (!portGroups.has(groupId)) portGroups.set(groupId, []);
        portGroups.get(groupId).push(port);
      }
    }
    return tablePorts.get(portId);
  };

  const elkEdges = [];
  movableRelationships.forEach((relationship, relationshipIndex) => {
    const startTable = tablesById.get(relationship.startTableId);
    const endTable = tablesById.get(relationship.endTableId);
    const fieldPairs = getRelationshipFields(relationship);
    const reversed = reversedRelationships.has(relationship);
    fieldPairs.forEach((fieldPair, fieldPairIndex) => {
      const id = `relationship_${relationshipIndex}_field_${fieldPairIndex}`;
      const start = getOrCreatePort(
        startTable,
        fieldPair.startFieldId,
        reversed ? "WEST" : "EAST",
        id,
      );
      const end = getOrCreatePort(
        endTable,
        fieldPair.endFieldId,
        reversed || startTable === endTable ? "EAST" : "WEST",
        id + "_target",
      );
      if (routeEdges && fieldPairs.length === 1) {
        routeByEdgeId.set(id, {
          relationship,
          start,
          end,
          startRowY: start.y,
          endRowY: end.y,
          fieldPair,
          reversed,
        });
      }
      elkEdges.push({
        id,
        sources: [reversed ? end.id : start.id],
        targets: [reversed ? start.id : end.id],
      });
    });
  });
  const crowdedPorts = new Set();
  for (const ports of portGroups.values()) {
    const middle = (ports.length - 1) / 2;
    const gap = Math.min(
      7,
      (tableFieldHeight - 8) / Math.max(1, ports.length - 1),
    );
    ports.forEach((port, index) => {
      port.y += (index - middle) * gap;
      if (ports.length >= 5) crowdedPorts.add(port.id);
    });
  }

  const elkGraph = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": String(tableSpacing),
      "elk.layered.spacing.nodeNodeBetweenLayers": String(layerSpacing),
      "elk.spacing.componentComponent": String(disconnectedGroupSpacing),
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.aspectRatio": String(targetAspectRatio),
      ...(routeEdges && {
        "elk.spacing.nodeNode": "36",
        "elk.layered.spacing.nodeNodeBetweenLayers": "165",
        "elk.layered.spacing.edgeEdgeBetweenLayers": "14",
        "elk.layered.spacing.edgeNodeBetweenLayers": "24",
        "elk.layered.highDegreeNodes.treatment": "true",
        "elk.layered.considerModelOrder.strategy": "NONE",
      }),
    },
    children: movableTables.map((table) => ({
      id: String(table.id),
      tableId: table.id,
      ...measureTable(table),
      layoutOptions: { "elk.portConstraints": "FIXED_POS" },
      ports: [...portsByTableId.get(table.id).values()],
    })),
    edges: elkEdges,
  };

  const elk = await loadElkLayoutEngine();
  const result = await elk.layout(elkGraph);
  if (routeEdges) {
    const lockedTableRight = Math.max(
      0,
      ...layoutTables
        .filter((table) => table.locked)
        .map((table) => table.x + getTableWidth(table) + tableSpacing),
    );
    const positions = new Map(
      (result.children ?? []).map((node) => [
        node.tableId,
        {
          id: node.tableId,
          x: node.x + lockedTableRight,
          y: node.y,
        },
      ]),
    );
    const routes = new Map();
    for (const edge of result.edges ?? []) {
      const metadata = routeByEdgeId.get(edge.id);
      if (!metadata || edge.sections?.length !== 1) continue;
      const {
        relationship,
        start,
        end,
        startRowY,
        endRowY,
        fieldPair,
        reversed,
      } = metadata;
      const { startPoint, endPoint, bendPoints = [] } = edge.sections[0];
      const endpoint = (tableId, fieldId, rowY) => {
        const { x, y } = positions.get(tableId);
        return [
          tableId,
          fieldId,
          x,
          y,
          measureTable(tablesById.get(tableId)).width,
          rowY,
        ];
      };
      const points = [startPoint, ...bendPoints, endPoint].map(({ x, y }) => [
        x + lockedTableRight,
        y,
      ]);
      if (reversed) points.reverse();
      routes.set(relationship.id, {
        start: endpoint(
          relationship.startTableId,
          fieldPair.startFieldId,
          startRowY,
        ),
        end: endpoint(relationship.endTableId, fieldPair.endFieldId, endRowY),
        crowded: crowdedPorts.has(start.id) || crowdedPorts.has(end.id),
        points,
      });
    }
    const arrangedAreas = areas.flatMap((area) => {
      if (area.locked || area.hidden) return [];
      const members = layoutTables.filter((table) => table.areaId === area.id);
      if (
        members.length === 0 ||
        members.some((table) => !positions.has(table.id))
      )
        return [];
      const rectangles = members.map((table) => ({
        ...positions.get(table.id),
        ...measureTable(table),
      }));
      const x = Math.min(...rectangles.map((rect) => rect.x)) - areaPadding;
      const y = Math.min(...rectangles.map((rect) => rect.y)) - areaTitleHeight;
      const width =
        Math.max(...rectangles.map((rect) => rect.x + rect.width)) -
        x +
        areaPadding;
      const height =
        Math.max(...rectangles.map((rect) => rect.y + rect.height)) -
        y +
        areaPadding;
      return [{ id: area.id, x, y, width, height }];
    });
    return { tables: [...positions.values()], areas: arrangedAreas, routes };
  }
  return {
    tables: readTablePositionsFromElk(result),
    areas: [],
  };
}

async function arrangeWithElkStress({ tables, relationships, settings }) {
  const { movableTables, movableRelationships, measureTable } =
    collectMovableTables(tables, relationships, settings);

  const elkGraph = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "stress",
      "elk.stress.desiredEdgeLength": String(stressDesiredRelationshipLength),
      "elk.spacing.componentComponent": String(disconnectedGroupSpacing),
    },
    children: movableTables.map((table) => ({
      id: String(table.id),
      tableId: table.id,
      ...measureTable(table),
    })),
    edges: movableRelationships.map((relationship, relationshipIndex) => ({
      id: `relationship_${relationshipIndex}`,
      sources: [String(relationship.startTableId)],
      targets: [String(relationship.endTableId)],
    })),
  };

  const elk = await loadElkLayoutEngine();
  const tablePositions = readTablePositionsFromElk(await elk.layout(elkGraph));

  // The stress algorithm treats each table as a point, so it can place two
  // tables on top of each other. removeOverlaps then pushes those tables apart.
  const tableSizesById = new Map(
    movableTables.map((table) => [table.id, measureTable(table)]),
  );
  const tableRectangles = tablePositions.map((position) => ({
    ...position,
    ...tableSizesById.get(position.id),
  }));
  removeOverlaps(tableRectangles, tableSpacing);
  return { tables: moveToOrigin(tableRectangles), areas: [] };
}

// removeOverlaps pushes apart every pair of rectangles that sit closer than
// minimumGap. It moves each pair along the axis where the two overlap least,
// and it repeats until no pair sits too close.
export function removeOverlaps(rectangles, minimumGap) {
  for (let pass = 0; pass < overlapRemovalMaxPasses; pass++) {
    let movedAny = false;
    for (let firstIndex = 0; firstIndex < rectangles.length; firstIndex++) {
      for (
        let secondIndex = firstIndex + 1;
        secondIndex < rectangles.length;
        secondIndex++
      ) {
        const first = rectangles[firstIndex];
        const second = rectangles[secondIndex];
        const overlapX =
          Math.min(first.x + first.width, second.x + second.width) -
          Math.max(first.x, second.x) +
          minimumGap;
        const overlapY =
          Math.min(first.y + first.height, second.y + second.height) -
          Math.max(first.y, second.y) +
          minimumGap;
        if (overlapX <= 0 || overlapY <= 0) continue;
        movedAny = true;
        if (overlapX < overlapY) {
          const firstIsLeft =
            first.x + first.width / 2 <= second.x + second.width / 2;
          const shift = (firstIsLeft ? 1 : -1) * (overlapX / 2);
          first.x -= shift;
          second.x += shift;
        } else {
          const firstIsAbove =
            first.y + first.height / 2 <= second.y + second.height / 2;
          const shift = (firstIsAbove ? 1 : -1) * (overlapY / 2);
          first.y -= shift;
          second.y += shift;
        }
      }
    }
    if (!movedAny) break;
  }
  return rectangles;
}

function moveToOrigin(rectangles) {
  const minimumX = Math.min(...rectangles.map((r) => r.x));
  const minimumY = Math.min(...rectangles.map((r) => r.y));
  return rectangles.map((rectangle) => ({
    id: rectangle.id,
    x: Math.round(rectangle.x - minimumX),
    y: Math.round(rectangle.y - minimumY),
  }));
}

// arrangeBySubjectArea lays out the tables of each subject area with Dagre and
// sizes the area to fit them. It then packs the areas in rows, in the order of
// the Areas tab. Tables outside every area go into one more group at the end.
// It leaves locked and hidden areas, and the tables in them, where they are.
function arrangeBySubjectArea({ tables, relationships, areas, settings }) {
  const relatedFieldKeysByTable = getRelatedFieldKeysByTable(relationships);
  const getTableRectangle = (table) => ({
    x: table.x,
    y: table.y,
    width: getTableWidth(table),
    height: getTableHeight(
      table,
      settings.showComments,
      relatedFieldKeysByTable.get(table.id),
    ),
  });
  const getTableAreaId = (table) =>
    table.areaId !== undefined
      ? table.areaId
      : findContainingArea(getTableRectangle(table), areas)?.id ?? null;

  const fixedAreaIds = new Set(
    areas.filter((a) => a.locked || a.hidden).map((a) => a.id),
  );
  const knownAreaIds = new Set(areas.map((a) => a.id));
  const tablesByAreaId = new Map();
  for (const table of tables) {
    if (table.locked) continue;
    const tableAreaId = getTableAreaId(table);
    if (fixedAreaIds.has(tableAreaId)) continue;
    const groupAreaId = knownAreaIds.has(tableAreaId) ? tableAreaId : null;
    if (!tablesByAreaId.has(groupAreaId)) tablesByAreaId.set(groupAreaId, []);
    tablesByAreaId.get(groupAreaId).push(table);
  }

  const areaGroups = [];
  const areaIdsInTabOrder = [
    ...areas.filter((a) => !fixedAreaIds.has(a.id)).map((a) => a.id),
    null,
  ];
  for (const areaId of areaIdsInTabOrder) {
    const groupTables = tablesByAreaId.get(areaId);
    if (!groupTables?.length) continue;
    const groupTableIds = new Set(groupTables.map((t) => t.id));
    const groupRelationships = relationships.filter(
      (r) =>
        groupTableIds.has(r.startTableId) && groupTableIds.has(r.endTableId),
    );
    const groupTablePositions = autoArrange(
      groupTables,
      groupRelationships,
      settings,
    );
    const groupTablesById = new Map(groupTables.map((t) => [t.id, t]));
    const contentWidth = Math.max(
      ...groupTablePositions.map(
        (position) =>
          position.x + getTableWidth(groupTablesById.get(position.id)),
      ),
    );
    const contentHeight = Math.max(
      ...groupTablePositions.map(
        (position) =>
          position.y +
          getTableRectangle(groupTablesById.get(position.id)).height,
      ),
    );
    const isUnassigned = areaId === null;
    areaGroups.push({
      areaId,
      tablePositions: groupTablePositions,
      width: contentWidth + (isUnassigned ? 0 : 2 * areaPadding),
      height:
        contentHeight + (isUnassigned ? 0 : areaPadding + areaTitleHeight),
      contentOffset: isUnassigned ? { x: 0, y: 0 } : areaContentOffset,
    });
  }

  const totalFootprint = areaGroups.reduce(
    (sum, group) =>
      sum + (group.width + areaSpacing) * (group.height + areaSpacing),
    0,
  );
  const rowWidthLimit = Math.max(
    ...areaGroups.map((group) => group.width),
    Math.sqrt(totalFootprint * targetAspectRatio),
  );

  const arrangedTables = [];
  const arrangedAreas = [];
  let cursorX = 0;
  let cursorY = 0;
  let currentRowHeight = 0;
  for (const group of areaGroups) {
    if (cursorX > 0 && cursorX + group.width > rowWidthLimit) {
      cursorX = 0;
      cursorY += currentRowHeight + areaSpacing;
      currentRowHeight = 0;
    }
    for (const position of group.tablePositions) {
      arrangedTables.push({
        id: position.id,
        x: cursorX + group.contentOffset.x + position.x,
        y: cursorY + group.contentOffset.y + position.y,
      });
    }
    if (group.areaId !== null) {
      arrangedAreas.push({
        id: group.areaId,
        x: cursorX,
        y: cursorY,
        width: group.width,
        height: group.height,
      });
    }
    cursorX += group.width + areaSpacing;
    currentRowHeight = Math.max(currentRowHeight, group.height);
  }

  return { tables: arrangedTables, areas: arrangedAreas };
}
