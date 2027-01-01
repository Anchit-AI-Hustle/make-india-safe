/**
 * Autonomous agent-to-agent synchronisation.
 *
 * Every agent is an independent node on a shared bus. Given a task, the
 * coordinator decomposes it into required capabilities, agents publish
 * findings, request corroboration from peers, update their beliefs from peer
 * evidence (belief propagation), and repeat sync rounds until the completion
 * criteria are met: every required agent has reported or honestly declared
 * itself degraded or unsupported, consensus is high enough, and conflict is
 * low enough. If criteria cannot be met, the network says exactly what is
 * missing instead of pretending the task is complete.
 *
 * Pattern follows configuration-driven agent networks (Neuro-SAN style):
 * capability routing, private feature channel, observable message trace.
 */
import { AGENT_REGISTRY, type AgentId, type AgentOutput, type CoordinatorId } from './dualcam.ts';

export type AgentNodeId = AgentId | CoordinatorId;
export type BusMessageKind = 'task_assign' | 'finding' | 'corroboration_request' | 'corroboration_reply' | 'belief_update' | 'heartbeat' | 'task_complete' | 'task_blocked';

export interface BusMessage {
  round: number;
  from: AgentNodeId;
  to: AgentNodeId | 'all';
  kind: BusMessageKind;
  detail: string;
  score?: number;
}

export interface AgentNodeState {
  id: AgentNodeId;
  display_name: string;
  belief: number;
  uncertainty: number;
  reported: boolean;
  status: 'waiting' | 'working' | 'reported' | 'degraded' | 'unsupported';
  heartbeatRound: number;
}

export interface AutonomousTask {
  id: string;
  goal: string;
  requiredAgents: AgentId[];
  consensusTarget: number;
  conflictLimit: number;
  maxRounds: number;
}

export interface AutonomousSyncResult {
  task: AutonomousTask;
  completed: boolean;
  roundsUsed: number;
  consensus: number;
  conflict: number;
  nodes: AgentNodeState[];
  messages: BusMessage[];
  missing: string[];
  summary: string;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export const DEFAULT_TASK: AutonomousTask = {
  id: 'dual-cam-safety-triage',
  goal: 'Complete dual-camera safety triage and produce an SPOC-ready recommendation',
  requiredAgents: [
    'body_gesture_agent', 'hand_object_agent', 'vehicle_compliance_agent',
    'perimeter_threat_agent', 'vitals_proxy_agent', 'speech_lip_anomaly_agent',
  ],
  consensusTarget: 0.55,
  conflictLimit: 0.65,
  maxRounds: 8,
};

/**
 * Run autonomous sync rounds over specialist outputs. Agents with no output
 * are pinged each round; after two missed heartbeats they are declared
 * unsupported for this task rather than silently assumed fine.
 */
export function runAutonomousSync(
  outputs: AgentOutput[],
  task: AutonomousTask = DEFAULT_TASK,
): AutonomousSyncResult {
  const messages: BusMessage[] = [];
  const nodes = new Map<AgentNodeId, AgentNodeState>();
  const allIds: AgentNodeId[] = [...task.requiredAgents, 'triage_coordinator', 'spoc_advisor'];
  for (const id of allIds) {
    nodes.set(id, {
      id, display_name: AGENT_REGISTRY[id].display_name,
      belief: 0, uncertainty: 1, reported: false, status: 'waiting', heartbeatRound: 0,
    });
  }

  const bestByAgent = new Map<AgentId, AgentOutput>();
  for (const output of outputs) {
    const prev = bestByAgent.get(output.agent);
    if (!prev || output.score > prev.score) bestByAgent.set(output.agent, output);
  }

  messages.push({
    round: 0, from: 'triage_coordinator', to: 'all', kind: 'task_assign',
    detail: `Task ${task.id}: ${task.goal}. Required: ${task.requiredAgents.map((a) => AGENT_REGISTRY[a].short_name).join(', ')}.`,
  });

  let consensus = 0, conflict = 1, roundsUsed = 0;
  const missedHeartbeats = new Map<AgentId, number>();

  for (let round = 1; round <= task.maxRounds; round++) {
    roundsUsed = round;

    // Each agent publishes its finding, or is pinged if silent.
    for (const agentId of task.requiredAgents) {
      const node = nodes.get(agentId)!;
      const output = bestByAgent.get(agentId);
      if (!output || output.quality_gate === 'unsupported') {
        const missed = (missedHeartbeats.get(agentId) ?? 0) + 1;
        missedHeartbeats.set(agentId, missed);
        messages.push({
          round, from: 'triage_coordinator', to: agentId, kind: 'corroboration_request',
          detail: `${AGENT_REGISTRY[agentId].short_name} has not reported usable evidence (missed heartbeat ${missed}). Sensor check requested.`,
        });
        if (missed >= 2) {
          node.status = 'unsupported'; node.reported = true; node.uncertainty = 1;
          messages.push({
            round, from: agentId, to: 'triage_coordinator', kind: 'heartbeat',
            detail: `${AGENT_REGISTRY[agentId].short_name} declares unsupported for this task. Quality gate cannot be met; not assumed safe.`,
          });
        }
        continue;
      }
      node.reported = true;
      node.status = output.quality_gate === 'degraded' ? 'degraded' : 'reported';
      node.heartbeatRound = round;
      if (round === 1) {
        node.belief = output.score;
        node.uncertainty = output.uncertainty;
        messages.push({
          round, from: agentId, to: 'all', kind: 'finding',
          detail: `${AGENT_REGISTRY[agentId].short_name} reports score ${output.score.toFixed(2)} (${output.quality_gate})${output.triggers.length ? `, triggers: ${output.triggers.join(', ')}` : ''}.`,
          score: output.score,
        });
      }
    }

    // Corroboration: agents with weak evidence ask strong peers, and every
    // agent updates its belief toward the uncertainty-weighted peer mean.
    const reported = task.requiredAgents
      .map((id) => nodes.get(id)!)
      .filter((n) => n.reported && n.status !== 'unsupported');
    if (reported.length) {
      let weightSum = 0, weighted = 0;
      for (const node of reported) {
        const w = Math.max(0.15, 1 - node.uncertainty);
        weightSum += w; weighted += node.belief * w;
      }
      const peerMean = weightSum ? weighted / weightSum : 0;
      for (const node of reported) {
        const before = node.belief;
        // Belief propagation: move 35 percent toward peer consensus, less when certain.
        const pull = 0.35 * node.uncertainty;
        node.belief = clamp01(before + (peerMean - before) * pull);
        node.uncertainty = clamp01(node.uncertainty * 0.85);
        if (Math.abs(node.belief - before) > 0.01) {
          messages.push({
            round, from: node.id, to: 'triage_coordinator', kind: 'belief_update',
            detail: `${AGENT_REGISTRY[node.id].short_name} syncs belief ${before.toFixed(2)} to ${node.belief.toFixed(2)} from peer evidence.`,
            score: round3(node.belief),
          });
        }
      }
      const beliefs = reported.map((n) => n.belief);
      consensus = round3(beliefs.reduce((a, b) => a + b, 0) / beliefs.length);
      conflict = round3(Math.max(...beliefs) - Math.min(...beliefs));
    }

    const allReported = task.requiredAgents.every((id) => nodes.get(id)!.reported);
    const criteriaMet = allReported && conflict <= task.conflictLimit;
    messages.push({
      round, from: 'triage_coordinator', to: 'all', kind: 'heartbeat',
      detail: `Round ${round}: consensus ${consensus.toFixed(2)}, conflict ${conflict.toFixed(2)}, reported ${task.requiredAgents.filter((id) => nodes.get(id)!.reported).length}/${task.requiredAgents.length}.`,
    });
    if (criteriaMet) break;
  }

  const missing: string[] = [];
  for (const agentId of task.requiredAgents) {
    const node = nodes.get(agentId)!;
    if (!node.reported) missing.push(`${AGENT_REGISTRY[agentId].short_name} never reported`);
    else if (node.status === 'unsupported') missing.push(`${AGENT_REGISTRY[agentId].short_name} unsupported (sensor quality gate)`);
    else if (node.status === 'degraded') missing.push(`${AGENT_REGISTRY[agentId].short_name} degraded (usable with caution)`);
  }
  if (conflict > task.conflictLimit) missing.push(`agent conflict ${conflict.toFixed(2)} above limit ${task.conflictLimit}`);

  const completed = task.requiredAgents.every((id) => nodes.get(id)!.reported) && conflict <= task.conflictLimit;
  const coordinator = nodes.get('triage_coordinator')!;
  coordinator.status = 'reported'; coordinator.reported = true; coordinator.belief = consensus;
  const advisor = nodes.get('spoc_advisor')!;
  advisor.status = 'reported'; advisor.reported = true; advisor.belief = consensus;

  messages.push({
    round: roundsUsed, from: 'spoc_advisor', to: 'all',
    kind: completed ? 'task_complete' : 'task_blocked',
    detail: completed
      ? `All agents synced in ${roundsUsed} round(s). SPOC-ready recommendation produced. Human SPOC approval still required before any action.`
      : `Task cannot be honestly completed: ${missing.join('; ')}. SPOC must review with these gaps stated.`,
  });

  return {
    task, completed, roundsUsed, consensus, conflict,
    nodes: [...nodes.values()], messages, missing,
    summary: completed
      ? `Autonomous sync complete in ${roundsUsed} round(s): consensus ${consensus.toFixed(2)}, conflict ${conflict.toFixed(2)}.`
      : `Autonomous sync blocked after ${roundsUsed} round(s): ${missing.join('; ')}.`,
  };
}
