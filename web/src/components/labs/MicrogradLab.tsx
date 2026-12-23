import React, { useMemo, useState } from 'react';
import { IconCheck, IconCpu, IconRefresh, IconSpark } from '@/components/Icons';

export interface MicrogradLabProps {
  lang: 'zh' | 'en';
}

interface ScalarNode {
  id: string;
  label: string;
  op: string;
  data: number;
  grad: number;
  formulaZh: string;
  formulaEn: string;
  derivZh: string;
  derivEn: string;
  parents: string[];
}

interface GraphEvalResult {
  nodes: Record<string, ScalarNode>;
  order: string[];
  maxAbsGrad: number;
  loss: number;
  yPred: number;
  preAct: number;
}

class Value {
  data: number;
  grad: number;
  readonly _prev: Value[];
  _backward: () => void;

  constructor(data: number, children: Value[] = []) {
    this.data = data;
    this.grad = 0;
    this._prev = children;
    this._backward = () => {};
  }

  add(other: Value): Value {
    const out = new Value(this.data + other.data, [this, other]);
    out._backward = () => {
      this.grad += out.grad;
      other.grad += out.grad;
    };
    return out;
  }

  sub(other: Value): Value {
    const out = new Value(this.data - other.data, [this, other]);
    out._backward = () => {
      this.grad += out.grad;
      other.grad -= out.grad;
    };
    return out;
  }

  mul(other: Value): Value {
    const out = new Value(this.data * other.data, [this, other]);
    out._backward = () => {
      this.grad += other.data * out.grad;
      other.grad += this.data * out.grad;
    };
    return out;
  }

  square(): Value {
    const out = new Value(this.data * this.data, [this]);
    out._backward = () => {
      this.grad += 2 * this.data * out.grad;
    };
    return out;
  }

  tanh(): Value {
    const t = Math.tanh(this.data);
    const out = new Value(t, [this]);
    out._backward = () => {
      this.grad += (1 - t * t) * out.grad;
    };
    return out;
  }

  backward(): void {
    const topo: Value[] = [];
    const visited = new Set<Value>();
    const build = (v: Value) => {
      if (!visited.has(v)) {
        visited.add(v);
        for (const child of v._prev) {
          build(child);
        }
        topo.push(v);
      }
    };
    build(this);
    this.grad = 1.0;
    for (let i = topo.length - 1; i >= 0; i -= 1) {
      topo[i]._backward();
    }
  }
}

function fmt(n: number, digits = 4): string {
  if (!Number.isFinite(n)) return '0.0000';
  const cleaned = Math.abs(n) < 1e-9 ? 0 : n;
  return cleaned.toFixed(digits);
}

function clampParam(v: number): number {
  return Math.max(-8, Math.min(8, Math.round(v * 10000) / 10000));
}

function evaluateNeuronGraph(
  x1Val: number,
  x2Val: number,
  w1Val: number,
  w2Val: number,
  bVal: number,
  yTrueVal: number,
): GraphEvalResult {
  const x1 = new Value(x1Val);
  const w1 = new Value(w1Val);
  const x2 = new Value(x2Val);
  const w2 = new Value(w2Val);
  const b = new Value(bVal);
  const yTrue = new Value(yTrueVal);

  const p1 = x1.mul(w1);
  const p2 = x2.mul(w2);
  const sum = p1.add(p2);
  const preAct = sum.add(b);
  const y = preAct.tanh();
  const err = y.sub(yTrue);
  const loss = err.square();

  loss.backward();

  const nodes: Record<string, ScalarNode> = {
    x1: {
      id: 'x1',
      label: 'x1',
      op: 'input',
      data: x1.data,
      grad: x1.grad,
      formulaZh: '输入特征 x1（固定样本，不参与权重更新）',
      formulaEn: 'Input feature x1 (data sample, held fixed during SGD)',
      derivZh: `dL/dx1 = w1 * dL/d(x1*w1) = ${fmt(w1.data, 3)} * ${fmt(p1.grad, 4)} = ${fmt(x1.grad, 4)}`,
      derivEn: `dL/dx1 = w1 * dL/d(x1*w1) = ${fmt(w1.data, 3)} * ${fmt(p1.grad, 4)} = ${fmt(x1.grad, 4)}`,
      parents: [],
    },
    w1: {
      id: 'w1',
      label: 'w1',
      op: 'param',
      data: w1.data,
      grad: w1.grad,
      formulaZh: '可训练权重 w1（沿 -lr * dL/dw1 更新）',
      formulaEn: 'Trainable weight w1 (updated via w1 - lr * dL/dw1)',
      derivZh: `dL/dw1 = x1 * dL/d(x1*w1) = ${fmt(x1.data, 3)} * ${fmt(p1.grad, 4)} = ${fmt(w1.grad, 4)}`,
      derivEn: `dL/dw1 = x1 * dL/d(x1*w1) = ${fmt(x1.data, 3)} * ${fmt(p1.grad, 4)} = ${fmt(w1.grad, 4)}`,
      parents: [],
    },
    x2: {
      id: 'x2',
      label: 'x2',
      op: 'input',
      data: x2.data,
      grad: x2.grad,
      formulaZh: '输入特征 x2（固定样本，不参与权重更新）',
      formulaEn: 'Input feature x2 (data sample, held fixed during SGD)',
      derivZh: `dL/dx2 = w2 * dL/d(x2*w2) = ${fmt(w2.data, 3)} * ${fmt(p2.grad, 4)} = ${fmt(x2.grad, 4)}`,
      derivEn: `dL/dx2 = w2 * dL/d(x2*w2) = ${fmt(w2.data, 3)} * ${fmt(p2.grad, 4)} = ${fmt(x2.grad, 4)}`,
      parents: [],
    },
    w2: {
      id: 'w2',
      label: 'w2',
      op: 'param',
      data: w2.data,
      grad: w2.grad,
      formulaZh: '可训练权重 w2（沿 -lr * dL/dw2 更新）',
      formulaEn: 'Trainable weight w2 (updated via w2 - lr * dL/dw2)',
      derivZh: `dL/dw2 = x2 * dL/d(x2*w2) = ${fmt(x2.data, 3)} * ${fmt(p2.grad, 4)} = ${fmt(w2.grad, 4)}`,
      derivEn: `dL/dw2 = x2 * dL/d(x2*w2) = ${fmt(x2.data, 3)} * ${fmt(p2.grad, 4)} = ${fmt(w2.grad, 4)}`,
      parents: [],
    },
    b: {
      id: 'b',
      label: 'b',
      op: 'param',
      data: b.data,
      grad: b.grad,
      formulaZh: '偏置项 b（平移激活阈值，沿 -lr * dL/db 更新）',
      formulaEn: 'Bias b (shifts activation threshold, updated via b - lr * dL/db)',
      derivZh: `dL/db = 1 * dL/d(sum+b) = ${fmt(b.grad, 4)}`,
      derivEn: `dL/db = 1 * dL/d(sum+b) = ${fmt(b.grad, 4)}`,
      parents: [],
    },
    y_true: {
      id: 'y_true',
      label: 'y_true',
      op: 'target',
      data: yTrue.data,
      grad: yTrue.grad,
      formulaZh: '监督目标真值 y_true（位于 (-1, 1) 内以匹配 tanh 值域）',
      formulaEn: 'Ground-truth target y_true (inside (-1, 1) to match tanh range)',
      derivZh: `dL/dy_true = -2 * (y - y_true) = ${fmt(yTrue.grad, 4)}`,
      derivEn: `dL/dy_true = -2 * (y - y_true) = ${fmt(yTrue.grad, 4)}`,
      parents: [],
    },
    p1: {
      id: 'p1',
      label: 'x1*w1',
      op: '*',
      data: p1.data,
      grad: p1.grad,
      formulaZh: `乘积节点 p1 = x1 * w1 = ${fmt(x1.data, 2)} * ${fmt(w1.data, 2)} = ${fmt(p1.data, 4)}`,
      formulaEn: `Product node p1 = x1 * w1 = ${fmt(x1.data, 2)} * ${fmt(w1.data, 2)} = ${fmt(p1.data, 4)}`,
      derivZh: `加法路由直接复制上游梯度: dL/dp1 = dL/d(sum) = ${fmt(p1.grad, 4)}`,
      derivEn: `Addition copies upstream grad directly: dL/dp1 = dL/d(sum) = ${fmt(p1.grad, 4)}`,
      parents: ['x1', 'w1'],
    },
    p2: {
      id: 'p2',
      label: 'x2*w2',
      op: '*',
      data: p2.data,
      grad: p2.grad,
      formulaZh: `乘积节点 p2 = x2 * w2 = ${fmt(x2.data, 2)} * ${fmt(w2.data, 2)} = ${fmt(p2.data, 4)}`,
      formulaEn: `Product node p2 = x2 * w2 = ${fmt(x2.data, 2)} * ${fmt(w2.data, 2)} = ${fmt(p2.data, 4)}`,
      derivZh: `加法路由直接复制上游梯度: dL/dp2 = dL/d(sum) = ${fmt(p2.grad, 4)}`,
      derivEn: `Addition copies upstream grad directly: dL/dp2 = dL/d(sum) = ${fmt(p2.grad, 4)}`,
      parents: ['x2', 'w2'],
    },
    sum: {
      id: 'sum',
      label: 'sum',
      op: '+',
      data: sum.data,
      grad: sum.grad,
      formulaZh: `加权和 sum = x1*w1 + x2*w2 = ${fmt(sum.data, 4)}`,
      formulaEn: `Weighted sum = x1*w1 + x2*w2 = ${fmt(sum.data, 4)}`,
      derivZh: `dL/d(sum) = 1 * dL/d(sum+b) = ${fmt(sum.grad, 4)}`,
      derivEn: `dL/d(sum) = 1 * dL/d(sum+b) = ${fmt(sum.grad, 4)}`,
      parents: ['p1', 'p2'],
    },
    pre: {
      id: 'pre',
      label: 'sum+b',
      op: '+',
      data: preAct.data,
      grad: preAct.grad,
      formulaZh: `激活前输入 n = sum + b = ${fmt(preAct.data, 4)}`,
      formulaEn: `Pre-activation n = sum + b = ${fmt(preAct.data, 4)}`,
      derivZh: `局部导数 d(tanh)/dn = 1 - y^2 = ${fmt(1 - y.data * y.data, 4)}; dL/dn = (1 - y^2) * dL/dy = ${fmt(preAct.grad, 4)}`,
      derivEn: `Local deriv d(tanh)/dn = 1 - y^2 = ${fmt(1 - y.data * y.data, 4)}; dL/dn = (1 - y^2) * dL/dy = ${fmt(preAct.grad, 4)}`,
      parents: ['sum', 'b'],
    },
    y: {
      id: 'y',
      label: 'tanh',
      op: 'tanh',
      data: y.data,
      grad: y.grad,
      formulaZh: `神经元输出 y = tanh(sum+b) = ${fmt(y.data, 4)}`,
      formulaEn: `Neuron output y = tanh(sum+b) = ${fmt(y.data, 4)}`,
      derivZh: `MSE 局部导数 dL/dy = 2 * (y - y_true) = 2 * (${fmt(y.data, 4)} - ${fmt(yTrue.data, 2)}) = ${fmt(y.grad, 4)}`,
      derivEn: `MSE local deriv dL/dy = 2 * (y - y_true) = 2 * (${fmt(y.data, 4)} - ${fmt(yTrue.data, 2)}) = ${fmt(y.grad, 4)}`,
      parents: ['pre'],
    },
    loss: {
      id: 'loss',
      label: 'L',
      op: 'MSE',
      data: loss.data,
      grad: loss.grad,
      formulaZh: `均方误差 L = (y - y_true)^2 = (${fmt(err.data, 4)})^2 = ${fmt(loss.data, 4)}`,
      formulaEn: `MSE Loss L = (y - y_true)^2 = (${fmt(err.data, 4)})^2 = ${fmt(loss.data, 4)}`,
      derivZh: '反向传播起点: dL/dL = 1.0000',
      derivEn: 'Backprop seed: dL/dL = 1.0000',
      parents: ['y', 'y_true'],
    },
  };

  const order = ['x1', 'w1', 'x2', 'w2', 'b', 'y_true', 'p1', 'p2', 'sum', 'pre', 'y', 'loss'];
  const maxAbsGrad = Math.max(
    0.05,
    ...order.filter((id) => id !== 'loss').map((id) => Math.abs(nodes[id].grad)),
  );

  return {
    nodes,
    order,
    maxAbsGrad,
    loss: loss.data,
    yPred: y.data,
    preAct: preAct.data,
  };
}

interface NodePos {
  x: number;
  y: number;
  w: number;
  h: number;
}

const NODE_POS: Record<string, NodePos> = {
  x1: { x: 16, y: 18, w: 108, h: 52 },
  w1: { x: 16, y: 80, w: 108, h: 52 },
  x2: { x: 16, y: 152, w: 108, h: 52 },
  w2: { x: 16, y: 214, w: 108, h: 52 },
  b: { x: 312, y: 222, w: 108, h: 52 },
  y_true: { x: 594, y: 222, w: 112, h: 52 },
  p1: { x: 166, y: 48, w: 114, h: 56 },
  p2: { x: 166, y: 178, w: 114, h: 56 },
  sum: { x: 312, y: 112, w: 112, h: 56 },
  pre: { x: 454, y: 112, w: 112, h: 56 },
  y: { x: 594, y: 112, w: 114, h: 56 },
  loss: { x: 742, y: 138, w: 122, h: 64 },
};

const DAG_EDGES: Array<{ from: string; to: string }> = [
  { from: 'x1', to: 'p1' },
  { from: 'w1', to: 'p1' },
  { from: 'x2', to: 'p2' },
  { from: 'w2', to: 'p2' },
  { from: 'p1', to: 'sum' },
  { from: 'p2', to: 'sum' },
  { from: 'sum', to: 'pre' },
  { from: 'b', to: 'pre' },
  { from: 'pre', to: 'y' },
  { from: 'y', to: 'loss' },
  { from: 'y_true', to: 'loss' },
];

const INITIAL_PARAMS = {
  x1: 1.5,
  x2: -0.8,
  w1: -0.9,
  w2: 0.7,
  b: 0.35,
  yTrue: 0.85,
  lr: 0.15,
};

export const MicrogradLab: React.FC<MicrogradLabProps> = ({ lang }) => {
  const t = (zh: string, en: string) => (lang === 'en' ? en : zh);

  const [x1, setX1] = useState(INITIAL_PARAMS.x1);
  const [x2, setX2] = useState(INITIAL_PARAMS.x2);
  const [w1, setW1] = useState(INITIAL_PARAMS.w1);
  const [w2, setW2] = useState(INITIAL_PARAMS.w2);
  const [b, setB] = useState(INITIAL_PARAMS.b);
  const [yTrue, setYTrue] = useState(INITIAL_PARAMS.yTrue);
  const [lr, setLr] = useState(INITIAL_PARAMS.lr);

  const [lossHistory, setLossHistory] = useState<number[]>(() => [
    evaluateNeuronGraph(
      INITIAL_PARAMS.x1,
      INITIAL_PARAMS.x2,
      INITIAL_PARAMS.w1,
      INITIAL_PARAMS.w2,
      INITIAL_PARAMS.b,
      INITIAL_PARAMS.yTrue,
    ).loss,
  ]);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('w1');
  const [quizChoice, setQuizChoice] = useState<'decrease' | 'increase' | 'stay' | null>(null);

  const graph = useMemo(
    () => evaluateNeuronGraph(x1, x2, w1, w2, b, yTrue),
    [x1, x2, w1, w2, b, yTrue],
  );

  const selectedNode = graph.nodes[selectedNodeId] ?? graph.nodes.w1;
  const localTanhDeriv = 1 - graph.yPred * graph.yPred;
  const isSaturated = localTanhDeriv < 0.08;

  const runSteps = (count: number) => {
    let curW1 = w1;
    let curW2 = w2;
    let curB = b;
    const nextPoints: number[] = [];

    for (let i = 0; i < count; i += 1) {
      const ev = evaluateNeuronGraph(x1, x2, curW1, curW2, curB, yTrue);
      curW1 = clampParam(curW1 - lr * ev.nodes.w1.grad);
      curW2 = clampParam(curW2 - lr * ev.nodes.w2.grad);
      curB = clampParam(curB - lr * ev.nodes.b.grad);
      const after = evaluateNeuronGraph(x1, x2, curW1, curW2, curB, yTrue);
      nextPoints.push(after.loss);
    }

    setW1(curW1);
    setW2(curW2);
    setB(curB);
    setLossHistory((prev) => [...prev, ...nextPoints].slice(-80));
  };

  const applyPreset = (preset: 'default' | 'vanishing' | 'overshoot') => {
    const cfg =
      preset === 'vanishing'
        ? { x1: 2.0, x2: 1.5, w1: -2.6, w2: -2.2, b: -1.8, yTrue: 0.9, lr: 0.15 }
        : preset === 'overshoot'
          ? { x1: 1.8, x2: -1.2, w1: -0.4, w2: 0.5, b: 0.1, yTrue: 0.75, lr: 0.78 }
          : INITIAL_PARAMS;

    setX1(cfg.x1);
    setX2(cfg.x2);
    setW1(cfg.w1);
    setW2(cfg.w2);
    setB(cfg.b);
    setYTrue(cfg.yTrue);
    setLr(cfg.lr);
    setLossHistory([
      evaluateNeuronGraph(cfg.x1, cfg.x2, cfg.w1, cfg.w2, cfg.b, cfg.yTrue).loss,
    ]);
  };

  const gradTone = (node: ScalarNode) => {
    if (node.id === 'loss') {
      return { fill: '#f3efe8', stroke: '#18181b', badgeBg: '#18181b', badgeInk: '#ffffff' };
    }
    const mag = Math.abs(node.grad);
    if (mag < 0.001) {
      return { fill: '#faf8f5', stroke: '#cdc5b7', badgeBg: '#ebe5db', badgeInk: '#52525b' };
    }
    const intensity = Math.min(1, mag / graph.maxAbsGrad);
    if (node.grad > 0) {
      return {
        fill: intensity > 0.45 ? '#ffece0' : '#fff4ed',
        stroke: '#c84b15',
        badgeBg: '#c84b15',
        badgeInk: '#ffffff',
      };
    }
    return {
      fill: intensity > 0.45 ? '#dcf3e8' : '#edf7f2',
      stroke: '#1b7f56',
      badgeBg: '#1b7f56',
      badgeInk: '#ffffff',
    };
  };

  // Loss curve SVG geometry
  const curveW = 360;
  const curveH = 144;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 24;
  const maxLossPlot = Math.max(0.2, ...lossHistory);
  const curvePoints = lossHistory
    .map((val, idx) => {
      const denom = Math.max(1, lossHistory.length - 1);
      const px = padL + (idx / denom) * (curveW - padL - padR);
      const py = padT + (1 - val / maxLossPlot) * (curveH - padT - padB);
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(' ');
  const lastLoss = lossHistory[lossHistory.length - 1] ?? graph.loss;
  const lastX =
    lossHistory.length <= 1
      ? padL
      : padL + (curveW - padL - padR);
  const lastY = padT + (1 - lastLoss / maxLossPlot) * (curveH - padT - padB);

  return (
    <div className="ai-labs-container" data-testid="lab-micrograd">
      {/* Header card */}
      <div className="section-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="chip chip-ai-core">
                <IconCpu size={13} /> {t('实验 01 · 自动微分与反向传播', 'Lab 01 · Autograd & Backprop')}
              </span>
              <span className="chip num">y = tanh(w1*x1 + w2*x2 + b)</span>
              <span className="chip num">L = (y - y_true)^2</span>
            </div>
            <h2 className="h2" style={{ marginTop: 8 }}>
              {t(
                '标量计算图与反向传播解剖台（Micrograd 实时引擎）',
                'Scalar Computational Graph & Backpropagation Lab (Live Micrograd Engine)',
              )}
            </h2>
            <p className="small muted" style={{ marginTop: 4, maxWidth: '78ch' }}>
              {t(
                '拖动左侧输入与参数，或点击单步/十步梯度下降，直接透视每个中间节点的前向数值 data 与链式法则反向梯度 dL/d*。点击计算图中任意节点可查看局部导数推导。',
                'Drag inputs and weights or run SGD steps to inspect both forward data and exact chain-rule gradients dL/d* across every node. Click any DAG node to inspect its local derivative.',
              )}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => applyPreset('default')}
            >
              {t('默认训练', 'Default')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => applyPreset('vanishing')}
            >
              {t('tanh 梯度消失', 'Vanishing tanh')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => applyPreset('overshoot')}
            >
              {t('学习率过大震荡', 'High-LR Overshoot')}
            </button>
          </div>
        </div>

        {/* Live DAG SVG */}
        <div
          style={{
            background: 'var(--paper)',
            border: '1px solid var(--rule)',
            borderRadius: 'var(--r-btn)',
            padding: 12,
            overflowX: 'auto',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginBottom: 8,
            }}
          >
            <span className="xs" style={{ fontWeight: 700 }}>
              {t(
                '交互式有向无环图（DAG）：点击任意节点查看链式法则',
                'Interactive Directed Acyclic Graph (DAG): Click any node for chain-rule trace',
              )}
            </span>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }} className="xs muted">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    background: '#c84b15',
                    display: 'inline-block',
                  }}
                />
                {t('grad > 0（增大它 -> Loss 上升）', 'grad > 0 (raising node increases Loss)')}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    background: '#1b7f56',
                    display: 'inline-block',
                  }}
                />
                {t('grad < 0（增大它 -> Loss 下降）', 'grad < 0 (raising node reduces Loss)')}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    background: '#cdc5b7',
                    display: 'inline-block',
                  }}
                />
                {t('grad ~ 0（梯度消失/饱和）', 'grad ~ 0 (saturated/vanishing)')}
              </span>
            </div>
          </div>

          <svg
            viewBox="0 0 880 294"
            style={{ width: '100%', minWidth: 680, height: 'auto', display: 'block' }}
            role="img"
            aria-label={t('标量神经元计算图与反向传播梯度', 'Scalar neuron DAG with forward data and backward gradients')}
          >
            <defs>
              <marker
                id="mg-arrow-fwd"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#8b8579" />
              </marker>
            </defs>

            {/* Edges */}
            {DAG_EDGES.map((edge) => {
              const src = NODE_POS[edge.from];
              const dst = NODE_POS[edge.to];
              const srcNode = graph.nodes[edge.from];
              const xStart = src.x + src.w;
              const yStart = src.y + src.h / 2;
              const xEnd = dst.x;
              const yEnd = dst.y + dst.h / 2;
              const midX = (xStart + xEnd) / 2;
              const magRatio = Math.min(1, Math.abs(srcNode.grad) / graph.maxAbsGrad);
              const edgeColor =
                Math.abs(srcNode.grad) < 0.001
                  ? '#cdc5b7'
                  : srcNode.grad > 0
                    ? '#c84b15'
                    : '#1b7f56';

              return (
                <path
                  key={`${edge.from}-${edge.to}`}
                  d={`M ${xStart} ${yStart} C ${midX} ${yStart}, ${midX} ${yEnd}, ${xEnd - 2} ${yEnd}`}
                  fill="none"
                  stroke={edgeColor}
                  strokeWidth={1.25 + magRatio * 2.1}
                  strokeOpacity={0.35 + magRatio * 0.55}
                  markerEnd="url(#mg-arrow-fwd)"
                />
              );
            })}

            {/* Nodes */}
            {graph.order.map((id) => {
              const pos = NODE_POS[id];
              const node = graph.nodes[id];
              const tone = gradTone(node);
              const isSelected = selectedNodeId === id;
              const isTrainable = id === 'w1' || id === 'w2' || id === 'b';

              return (
                <g
                  key={id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  onClick={() => setSelectedNodeId(id)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={0}
                    y={0}
                    width={pos.w}
                    height={pos.h}
                    rx={9}
                    fill={tone.fill}
                    stroke={isSelected ? '#18181b' : tone.stroke}
                    strokeWidth={isSelected ? 2.4 : 1.3}
                  />
                  {/* Node header */}
                  <text
                    x={8}
                    y={15}
                    fontSize={11}
                    fontWeight={700}
                    fill="#18181b"
                    fontFamily="var(--font-mono)"
                  >
                    {node.label}
                  </text>
                  {isTrainable && (
                    <rect x={pos.w - 38} y={4} width={32} height={14} rx={4} fill="#0f5c66" />
                  )}
                  {isTrainable && (
                    <text
                      x={pos.w - 22}
                      y={14}
                      fontSize={8.5}
                      fontWeight={700}
                      fill="#ffffff"
                      textAnchor="middle"
                    >
                      SGD
                    </text>
                  )}
                  {!isTrainable && (
                    <text
                      x={pos.w - 8}
                      y={15}
                      fontSize={9}
                      fill="#71717a"
                      textAnchor="end"
                      fontFamily="var(--font-mono)"
                    >
                      {node.op}
                    </text>
                  )}

                  {/* Data line */}
                  <text
                    x={8}
                    y={31}
                    fontSize={10.5}
                    fill="#18181b"
                    fontFamily="var(--font-mono)"
                  >
                    data {fmt(node.data, 3)}
                  </text>

                  {/* Grad badge */}
                  <rect
                    x={6}
                    y={pos.h - 19}
                    width={pos.w - 12}
                    height={15}
                    rx={4}
                    fill={tone.badgeBg}
                  />
                  <text
                    x={pos.w / 2}
                    y={pos.h - 8.5}
                    fontSize={9.5}
                    fontWeight={700}
                    fill={tone.badgeInk}
                    textAnchor="middle"
                    fontFamily="var(--font-mono)"
                  >
                    grad {node.grad >= 0 ? '+' : ''}
                    {fmt(node.grad, 3)}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Selected Node Chain-Rule Inspector */}
          <div
            className="ai-lab-subbox"
            style={{ marginTop: 10, background: 'var(--surface)' }}
            data-testid="micrograd-node-inspector"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
              <strong className="small">
                {t(`当前聚焦节点: ${selectedNode.label}`, `Focused Node: ${selectedNode.label}`)}
              </strong>
              <span className="xs num muted" style={{ fontFamily: 'var(--font-mono)' }}>
                data = {fmt(selectedNode.data, 4)} | dL/d({selectedNode.label}) = {fmt(selectedNode.grad, 4)}
              </span>
            </div>
            <div className="xs muted">{t(selectedNode.formulaZh, selectedNode.formulaEn)}</div>
            <div className="xs num" style={{ fontFamily: 'var(--font-mono)', color: 'var(--ai-core-ink)' }}>
              {t(selectedNode.derivZh, selectedNode.derivEn)}
            </div>
          </div>
        </div>

        {isSaturated && (
          <div className="ai-lab-caution-box xs" data-testid="micrograd-vanishing-alert">
            <strong>{t('检测到 tanh 激活饱和（梯度消失）: ', 'tanh Saturation Detected (Vanishing Gradient): ')}</strong>
            {t(
              `当前 sum+b = ${fmt(graph.preAct, 2)}，导致 1 - tanh^2 = ${fmt(localTanhDeriv, 4)} 接近 0，反向梯度被压扁，参数几乎无法移动。试着调小权重或偏置观察梯度恢复。`,
              `Current sum+b = ${fmt(graph.preAct, 2)}, making local derivative 1 - tanh^2 = ${fmt(localTanhDeriv, 4)} near zero. Backprop signal collapses so weights barely move.`,
            )}
          </div>
        )}
      </div>

      {/* Two-column: Controls left, Optimization & Self-Check right */}
      <div className="ai-lab-two-col">
        {/* Left: Sliders */}
        <div className="section-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h3 className="h3">{t('A. 输入样本、可训练参数与学习率', 'A. Inputs, Trainable Parameters & Learning Rate')}</h3>
            <span className="chip num">Step #{lossHistory.length - 1}</span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: 10,
            }}
          >
            {[
              { label: 'x1 (input)', val: x1, set: setX1, min: -2, max: 2, step: 0.1 },
              { label: 'x2 (input)', val: x2, set: setX2, min: -2, max: 2, step: 0.1 },
              { label: 'w1 (weight)', val: w1, set: setW1, min: -3, max: 3, step: 0.05 },
              { label: 'w2 (weight)', val: w2, set: setW2, min: -3, max: 3, step: 0.05 },
              { label: 'b (bias)', val: b, set: setB, min: -3, max: 3, step: 0.05 },
              { label: 'y_true (target)', val: yTrue, set: setYTrue, min: -0.95, max: 0.95, step: 0.05 },
            ].map((item) => (
              <label key={item.label} className="ai-slider-row">
                <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{item.label}</span>
                  <strong className="num">{fmt(item.val, 3)}</strong>
                </span>
                <input
                  type="range"
                  min={item.min}
                  max={item.max}
                  step={item.step}
                  value={Math.max(item.min, Math.min(item.max, item.val))}
                  onChange={(e) => item.set(Number(e.target.value))}
                />
              </label>
            ))}
          </div>

          <label className="ai-slider-row">
            <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 700 }}>
                {t('学习率 Learning Rate (lr)', 'Learning Rate (lr)')}
              </span>
              <strong className="num" style={{ fontFamily: 'var(--font-mono)' }}>
                {lr.toFixed(2)}
              </strong>
            </span>
            <input
              type="range"
              min={0.01}
              max={0.85}
              step={0.01}
              value={lr}
              onChange={(e) => setLr(Number(e.target.value))}
            />
          </label>

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => runSteps(1)}
              data-testid="micrograd-step-1"
            >
              <IconSpark size={15} />
              {t('执行 1 步梯度下降', 'Run 1 Gradient Descent Step')}
            </button>
            <button
              type="button"
              className="btn btn-ink btn-sm"
              onClick={() => runSteps(10)}
              data-testid="micrograd-step-10"
            >
              {t('连跑 10 步', 'Run 10 Steps')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => applyPreset('default')}
              data-testid="micrograd-reset"
            >
              <IconRefresh size={14} />
              {t('重置', 'Reset')}
            </button>
          </div>

          {/* Live SGD Update Preview */}
          <div className="ai-lab-subbox xs num" style={{ fontFamily: 'var(--font-mono)' }}>
            <div style={{ fontWeight: 700, fontFamily: 'var(--font-sans)' }}>
              {t('下一步 SGD 参数更新预览:', 'Next SGD Update Preview:')}
            </div>
            <div>
              w1_next = {fmt(w1, 3)} - {lr.toFixed(2)} * ({fmt(graph.nodes.w1.grad, 4)}) ={' '}
              <strong>{fmt(clampParam(w1 - lr * graph.nodes.w1.grad), 4)}</strong>
            </div>
            <div>
              w2_next = {fmt(w2, 3)} - {lr.toFixed(2)} * ({fmt(graph.nodes.w2.grad, 4)}) ={' '}
              <strong>{fmt(clampParam(w2 - lr * graph.nodes.w2.grad), 4)}</strong>
            </div>
            <div>
              b_next  = {fmt(b, 3)} - {lr.toFixed(2)} * ({fmt(graph.nodes.b.grad, 4)}) ={' '}
              <strong>{fmt(clampParam(b - lr * graph.nodes.b.grad), 4)}</strong>
            </div>
          </div>
        </div>

        {/* Right: Loss curve + Self-Check */}
        <div className="section-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h3 className="h3">{t('B. 实时损失下降曲线 (MSE Loss)', 'B. Live Loss Curve (MSE Loss)')}</h3>
            <span className="chip chip-evidence num" data-testid="micrograd-loss-chip">
              L = {fmt(graph.loss, 5)}
            </span>
          </div>

          {/* Inline KPI strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 8,
            }}
          >
            <div className="ai-lab-subbox">
              <span className="xs muted">{t('预测值 y', 'Prediction y')}</span>
              <strong className="num" style={{ fontSize: 16 }}>
                {fmt(graph.yPred, 4)}
              </strong>
            </div>
            <div className="ai-lab-subbox">
              <span className="xs muted">{t('目标值 y_true', 'Target y_true')}</span>
              <strong className="num" style={{ fontSize: 16 }}>
                {fmt(yTrue, 2)}
              </strong>
            </div>
            <div className="ai-lab-subbox">
              <span className="xs muted">{t('绝对误差 |y - y_true|', 'Abs Error')}</span>
              <strong className="num" style={{ fontSize: 16, color: 'var(--ai-core-ink)' }}>
                {fmt(Math.abs(graph.yPred - yTrue), 4)}
              </strong>
            </div>
          </div>

          {/* SVG Loss Curve */}
          <div
            style={{
              background: 'var(--paper)',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-sm)',
              padding: 8,
            }}
          >
            <svg
              viewBox={`0 0 ${curveW} ${curveH}`}
              style={{ width: '100%', height: 'auto', display: 'block' }}
              role="img"
              aria-label={t('梯度下降损失轨迹图', 'Gradient descent loss curve')}
            >
              {[0, 0.5, 1].map((frac) => {
                const gy = padT + frac * (curveH - padT - padB);
                const val = maxLossPlot * (1 - frac);
                return (
                  <g key={frac}>
                    <line
                      x1={padL}
                      y1={gy}
                      x2={curveW - padR}
                      y2={gy}
                      stroke="#e6e0d5"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padL - 5}
                      y={gy + 3}
                      fontSize={9}
                      fill="#71717a"
                      textAnchor="end"
                      fontFamily="var(--font-mono)"
                    >
                      {val.toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {lossHistory.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#0f5c66"
                  strokeWidth={2.2}
                  strokeLinejoin="round"
                  points={curvePoints}
                />
              )}

              <circle cx={lastX} cy={lastY} r={4} fill="#c84b15" />

              <text
                x={padL}
                y={curveH - 6}
                fontSize={9}
                fill="#71717a"
                fontFamily="var(--font-mono)"
              >
                step 0
              </text>
              <text
                x={curveW - padR}
                y={curveH - 6}
                fontSize={9}
                fill="#71717a"
                textAnchor="end"
                fontFamily="var(--font-mono)"
              >
                step {lossHistory.length - 1}
              </text>
            </svg>
          </div>

          {/* 1-Question Self-Check */}
          <div
            style={{
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-sm)',
              padding: 12,
              background: 'var(--paper)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
            data-testid="micrograd-self-check"
          >
            <div className="xs" style={{ fontWeight: 700, color: 'var(--ai-core-ink)' }}>
              {t('1 题即时自测（链式法则直觉）', '1-Question Self-Check (Backprop Intuition)')}
            </div>
            <div className="small" style={{ fontWeight: 600 }}>
              {t(
                '如果当前测得 dL/dw1 > 0，为了让损失 L 变小，权重 w1 应该朝哪个方向更新？',
                'If dL/dw1 > 0, which direction should w1 move to reduce loss L?',
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[
                {
                  id: 'decrease' as const,
                  zh: '减小 w1（沿负梯度方向: w1 <- w1 - lr * dL/dw1）',
                  en: 'Decrease w1 (step opposite to gradient: w1 <- w1 - lr * dL/dw1)',
                },
                {
                  id: 'increase' as const,
                  zh: '增大 w1（沿正梯度方向: w1 <- w1 + lr * dL/dw1）',
                  en: 'Increase w1 (step along positive gradient: w1 <- w1 + lr * dL/dw1)',
                },
                {
                  id: 'stay' as const,
                  zh: '保持 w1 不变，只修改输入 x1',
                  en: 'Keep w1 fixed and modify input x1 instead',
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`btn btn-sm ${quizChoice === opt.id ? 'btn-ink' : 'btn-outline'}`}
                  style={{ justifyContent: 'flex-start', textAlign: 'left', whiteSpace: 'normal', padding: '6px 10px' }}
                  onClick={() => setQuizChoice(opt.id)}
                >
                  {t(opt.zh, opt.en)}
                </button>
              ))}
            </div>
            {quizChoice && (
              <div
                className={quizChoice === 'decrease' ? 'ai-lab-evidence-box xs' : 'ai-lab-caution-box xs'}
                style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}
              >
                {quizChoice === 'decrease' && <IconCheck size={14} />}
                <span>
                  {quizChoice === 'decrease'
                    ? t(
                        `正确！正斜率 dL/dw1 > 0 意味着增大 w1 会推高 Loss，因此必须减去 lr * dL/dw1。当前图中 w1 = ${fmt(w1, 3)}, dL/dw1 = ${fmt(graph.nodes.w1.grad, 4)}。`,
                        `Correct! A positive slope dL/dw1 > 0 means increasing w1 raises loss, so gradient descent subtracts lr * dL/dw1. Right now w1 = ${fmt(w1, 3)}, dL/dw1 = ${fmt(graph.nodes.w1.grad, 4)}.`,
                      )
                    : t(
                        '再想一下：梯度指向函数上升最快的方向。要降低损失 L，必须往梯度的反方向（减号）移动可训练权重，且输入样本 x1 不能随意篡改。',
                        'Look closely: the gradient points uphill toward higher loss. To minimize L, move trainable weights opposite to the gradient sign, and never alter fixed training inputs x1.',
                      )}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* License Attribution Footer */}
      <footer className="xs weak" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span>
          {t(
            '开源许可署名: Adapted from karpathy/micrograd (MIT). 全部计算在浏览器本地确定性运行。',
            'Attribution: Adapted from karpathy/micrograd (MIT). 100% deterministic in-browser autograd.',
          )}
        </span>
        <span className="num">K2 · Reverse-Mode Autograd</span>
      </footer>
    </div>
  );
};
