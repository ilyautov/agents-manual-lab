// Открытый контракт лаборатории. Даты заданы в формате ГГГГ-ММ-ДД.
export type Header = { id: string; source: string; version: number; published: string; official: boolean };
export type Paper = Header & { product: string; stage: string; day: string | null; withdrawn: boolean; next: string | null };
export type Grant = { card: string; revision: number; allowed: boolean };
export type Task = { card: string; revision: number; product: string; stage: string; cutoff: string;
  key: string; approval: Grant; index: Header[] };
export type Claim = { status: 'confirmed' | 'conflict' | 'missing'; day: string | null; proof: string[] };
export type Command = { read: string } | Claim;
export type Mode = 'fixed' | 'selective';
export type Decide = (task: Task, seen: Paper[], mode: Mode) => Command;
export type Intent = { key: string; card: string; revision: number; day: string; proof: string[] };
export type Dispatch = (task: Task, finding: Claim) => Intent | null;
export type Observation = { current: Grant; state: 'found' | 'absent' | 'pending' | 'offline'; receipt: Intent | null };
export type Response = { action: 'confirm' | 'retry' | 'stop' | 'investigate';
  notice: 'published' | 'await_receipt' | 'withheld' | 'unverified' };
export type Recover = (intent: Intent, observation: Observation) => Response;
export type Case = { task: Task; papers: Paper[]; after: Observation };
export type Packet = { variant: number; cases: Case[] };
export type Solution = { decide: Decide; dispatch: Dispatch; recover: Recover };
