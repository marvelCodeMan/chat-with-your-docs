import { ChatHistoryResponse, TurnResponse, type ChatTurn } from '@chat/shared';
import { z } from 'zod';
import { apiFetch } from './client';

const NoContent = z.undefined();

export async function getHistory(): Promise<ChatTurn[]> {
  return (await apiFetch('/api/chat', ChatHistoryResponse)).turns;
}

export async function ask(question: string): Promise<ChatTurn> {
  const body = { question };
  return (await apiFetch('/api/chat', TurnResponse, { method: 'POST', body })).turn;
}

export function clearHistory(): Promise<undefined> {
  return apiFetch('/api/chat', NoContent, { method: 'DELETE' });
}
