// Qual conta (empresa cliente do Synch Search) está sendo atendida neste momento.
//
// Cada conta tem o próprio banco de leads, configurações e WhatsApp. Em vez de passar o
// número da conta por todas as funções, ele viaja no "contexto assíncrono" (AsyncLocalStorage):
// tudo o que acontece dentro de uma requisição, de uma busca ou de uma mensagem do WhatsApp
// daquela conta enxerga só o banco dela.
import { AsyncLocalStorage } from 'node:async_hooks';

const als = new AsyncLocalStorage();
let fallback = process.env.SYNCH_DB === ':memory:' ? 1 : null; // testes rodam na conta 1

export function currentAccount() {
  return als.getStore()?.accountId ?? fallback;
}

/** Executa fn dentro da conta indicada (e tudo o que fn disparar depois, inclusive timers). */
export function withAccount(accountId, fn) {
  return als.run({ accountId: Number(accountId) }, fn);
}

/** Só para testes. */
export function setFallbackAccount(id) { fallback = id; }
