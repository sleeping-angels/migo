import {
  Background,
  BaseEdge,
  Controls,
  type Edge,
  EdgeLabelRenderer,
  Handle,
  type EdgeProps,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js';
import {
  type CSSProperties,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from 'react';
import { ThemeContext } from '@/hooks/use-theme';
import { cn } from '@/lib/utils';

export interface FlowDiagramNode {
  id: string;
  content: ReactNode;
  /** A start gets the brand border; an end, a dashed one. */
  kind?: 'start' | 'end';
}

export interface FlowDiagramEdge {
  source: string;
  target: string;
  label: string;
}

type Point = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };

/** Where ELK put every node, and the route and label spot of every edge. */
interface Layout {
  nodes: Map<string, Box>;
  edges: Map<string, { points: Point[]; label: Box | null }>;
}

const elk = new ELK();

const LABEL_FONT = 11;
const LABEL_HEIGHT = 18;

/** A rough label width, so ELK leaves room for it. */
function labelWidth(text: string) {
  return text.length * LABEL_FONT * 0.55 + 10;
}

function edgeId(edge: FlowDiagramEdge) {
  return `${edge.source}->${edge.target}`;
}

/**
 * Lays the diagram out top to bottom with ELK's layered algorithm, which
 * routes edges orthogonally around nodes and places their labels.
 */
async function layout(
  nodes: FlowDiagramNode[],
  edges: FlowDiagramEdge[],
  size: { width: number; height: number },
): Promise<Layout> {
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      // `nodes` order is the reading order: edges against it are the loops back.
      'elk.layered.cycleBreaking.strategy': 'MODEL_ORDER',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.spacing.nodeNode': '48',
      'elk.layered.spacing.nodeNodeBetweenLayers': '56',
      'elk.spacing.edgeNode': '24',
      'elk.spacing.edgeEdge': '16',
      'elk.layered.spacing.edgeNodeBetweenLayers': '24',
      'elk.spacing.edgeLabel': '4',
      'elk.edgeLabels.inline': 'true',
    },
    children: nodes.map((node) => ({ id: node.id, ...size })),
    edges: edges.map((edge) => ({
      id: edgeId(edge),
      sources: [edge.source],
      targets: [edge.target],
      labels: [
        {
          text: edge.label,
          width: labelWidth(edge.label),
          height: LABEL_HEIGHT,
        },
      ],
    })),
  };
  const result = await elk.layout(graph);
  return {
    nodes: new Map(
      (result.children ?? []).map((n) => [
        n.id,
        { x: n.x ?? 0, y: n.y ?? 0, width: size.width, height: size.height },
      ]),
    ),
    edges: new Map(
      (result.edges ?? []).map((e) => {
        const section = e.sections?.[0];
        const points = section
          ? [
              section.startPoint,
              ...(section.bendPoints ?? []),
              section.endPoint,
            ]
          : [];
        const label = e.labels?.[0];
        return [
          e.id,
          {
            points,
            label: label
              ? {
                  x: label.x ?? 0,
                  y: label.y ?? 0,
                  width: label.width ?? 0,
                  height: label.height ?? 0,
                }
              : null,
          },
        ];
      }),
    ),
  };
}

type BoxData = {
  content: ReactNode;
  kind?: 'start' | 'end';
  selected: boolean;
  selectable: boolean;
};

function BoxNode({ data }: NodeProps<Node<BoxData, 'box'>>) {
  return (
    <div
      className={cn(
        'flex size-full flex-col justify-center rounded-lg border bg-card px-3 py-2 text-left text-card-foreground shadow-xs',
        data.kind === 'start' && 'border-primary',
        data.kind === 'end' && 'border-dashed',
        data.selectable && 'cursor-pointer hover:border-ring',
        data.selected && 'border-ring ring-3 ring-ring/30',
      )}
    >
      {/* React Flow needs handles to draw edges; ELK routes them instead. */}
      <Handle type="target" position={Position.Top} className="invisible" />
      {data.content}
      <Handle type="source" position={Position.Bottom} className="invisible" />
    </div>
  );
}

type RoutedData = {
  points: Point[];
  label: Box | null;
  text: string;
  highlighted: boolean;
};

/** An edge drawn along ELK's route, with rounded corners. */
function RoutedEdge({ id, data, markerEnd }: EdgeProps<Edge<RoutedData>>) {
  if (!data?.points.length) return null;
  const { points, label, text, highlighted } = data;
  return (
    <>
      <BaseEdge
        id={id}
        path={roundedPath(points)}
        markerEnd={markerEnd}
        style={{
          stroke: highlighted ? 'var(--foreground)' : 'var(--muted-foreground)',
          strokeWidth: highlighted ? 1.75 : 1,
          opacity: highlighted ? 1 : 0.7,
        }}
      />
      {label && (
        <EdgeLabelRenderer>
          <div
            className={cn(
              'pointer-events-none absolute rounded-sm bg-background px-1 text-center leading-[18px] whitespace-nowrap',
              highlighted
                ? 'font-medium text-foreground'
                : 'text-muted-foreground',
            )}
            style={{
              fontSize: LABEL_FONT,
              transform: `translate(${label.x}px, ${label.y}px)`,
              minWidth: label.width,
            }}
          >
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/** An SVG path through `points`, its corners rounded. */
function roundedPath(points: Point[], radius = 8) {
  const [first, ...rest] = points;
  let path = `M ${first!.x} ${first!.y}`;
  rest.forEach((point, i) => {
    const next = rest[i + 1];
    const prev = points[i]!;
    if (!next) {
      path += ` L ${point.x} ${point.y}`;
      return;
    }
    const r = Math.min(
      radius,
      Math.hypot(point.x - prev.x, point.y - prev.y) / 2,
      Math.hypot(next.x - point.x, next.y - point.y) / 2,
    );
    const into = towards(point, prev, r);
    const out = towards(point, next, r);
    path += ` L ${into.x} ${into.y} Q ${point.x} ${point.y} ${out.x} ${out.y}`;
  });
  return path;
}

function towards(from: Point, to: Point, distance: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return {
    x: from.x + ((to.x - from.x) / length) * distance,
    y: from.y + ((to.y - from.y) / length) * distance,
  };
}

const nodeTypes = { box: BoxNode };
const edgeTypes = { routed: RoutedEdge };

const NODE_SIZE = { width: 200, height: 60 };

/** React Flow's colors from the app's theme tokens instead of its own grays. */
const themeVars = {
  '--xy-background-color': 'var(--background)',
  '--xy-background-pattern-dots-color': 'var(--border)',
  '--xy-controls-button-background-color': 'var(--card)',
  '--xy-controls-button-background-color-hover': 'var(--muted)',
  '--xy-controls-button-color': 'var(--foreground)',
  '--xy-controls-button-color-hover': 'var(--foreground)',
  '--xy-controls-button-border-color': 'var(--border)',
  '--xy-attribution-background-color': 'transparent',
} as CSSProperties;

/** Zooms to the `focus` nodes, or the whole diagram, whenever they change. */
function Viewport({ layout, focus }: { layout: Layout; focus?: string[] }) {
  const { fitBounds } = useReactFlow();
  const key = focus?.join(',') ?? '';
  useEffect(() => {
    const ids = key ? key.split(',') : null;
    const boxes = [...layout.nodes]
      .filter(([id]) => !ids || ids.includes(id))
      .map(([, box]) => box);
    if (!boxes.length) return;
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    const width = Math.max(...boxes.map((b) => b.x + b.width)) - x;
    const height = Math.max(...boxes.map((b) => b.y + b.height)) - y;
    void fitBounds(
      { x, y, width, height },
      { padding: 0.12, duration: ids ? 300 : 0 },
    );
  }, [layout, key, fitBounds]);
  return null;
}

/**
 * A read-only flowchart, laid out top to bottom by ELK. Drag to pan; the
 * page keeps the scroll wheel. Pass `onSelect` to make nodes clickable, and
 * `focus` to zoom to some nodes instead of the whole diagram.
 */
export function FlowDiagram({
  nodes,
  edges,
  nodeSize = NODE_SIZE,
  selectedId,
  onSelect,
  focus,
  label,
  className,
}: {
  nodes: FlowDiagramNode[];
  edges: FlowDiagramEdge[];
  nodeSize?: { width: number; height: number };
  selectedId?: string;
  onSelect?: (id: string) => void;
  focus?: string[];
  /** What the diagram shows, for screen readers. */
  label: string;
  className?: string;
}) {
  const theme = useContext(ThemeContext)?.theme ?? 'system';
  // React Flow follows the OS by default; follow the app's theme instead.
  const dark =
    theme === 'dark' ||
    (theme === 'system' &&
      !!window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const [laidOut, setLaidOut] = useState<Layout | null>(null);
  useEffect(() => {
    let current = true;
    void layout(nodes, edges, nodeSize).then((result) => {
      if (current) setLaidOut(result);
    });
    return () => {
      current = false;
    };
  }, [nodes, edges, nodeSize]);

  const flowNodes: Node<BoxData, 'box'>[] = laidOut
    ? nodes.map((node) => {
        const box = laidOut.nodes.get(node.id)!;
        return {
          id: node.id,
          type: 'box',
          position: { x: box.x, y: box.y },
          style: { width: box.width, height: box.height },
          data: {
            content: node.content,
            kind: node.kind,
            selected: node.id === selectedId,
            selectable: !!onSelect,
          },
        };
      })
    : [];

  const flowEdges: Edge<RoutedData>[] = laidOut
    ? edges.map((edge) => {
        const route = laidOut.edges.get(edgeId(edge))!;
        const highlighted =
          !!selectedId &&
          (edge.source === selectedId || edge.target === selectedId);
        return {
          id: edgeId(edge),
          source: edge.source,
          target: edge.target,
          type: 'routed',
          zIndex: highlighted ? 1 : 0,
          markerEnd: {
            type: 'arrowclosed',
            color: highlighted
              ? 'var(--foreground)'
              : 'var(--muted-foreground)',
          },
          data: { ...route, text: edge.label, highlighted },
        };
      })
    : [];

  return (
    <div
      className={cn('overflow-hidden rounded-lg border', className)}
      role="figure"
      aria-label={label}
    >
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        forceColorMode={dark ? 'dark' : 'light'}
        style={themeVars}
        minZoom={0.3}
        nodesDraggable={false}
        nodesConnectable={false}
        edgesFocusable={false}
        zoomOnScroll={false}
        preventScrolling={false}
        onNodeClick={onSelect && ((_, node) => onSelect(node.id))}
      >
        <Background />
        <Controls showInteractive={false} position="top-right" />
        {laidOut && <Viewport layout={laidOut} focus={focus} />}
      </ReactFlow>
    </div>
  );
}
