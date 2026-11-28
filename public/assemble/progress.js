// The live checklist shown while a manual is being made: one row per pipeline step, with a result or the time taken.
import { el } from '../engine.js';
import { byId, show, hide } from './dom.js';

const FAILURE_NOTICE_MS = 4000;

export function startProgress() {
  byId('steps').replaceChildren();
  show('steps');
  return addStep;
}

function addStep(label) {
  const startedAt = performance.now();
  const row = el('div', { className: 'step' }, el('i'), el('span', { textContent: label }), el('small'));
  byId('steps').append(row);
  return {
    done(detail) {
      row.classList.add('done');
      row.lastChild.textContent = detail ?? `${((performance.now() - startedAt) / 1000).toFixed(1)}s`;
    },
    fail() { row.classList.add('fail'); },
  };
}

export function showFailure(error) {
  byId('steps').append(el('p', { textContent: `Something went wrong: ${error.message}` }));
  setTimeout(() => { hide('steps'); show('home'); }, FAILURE_NOTICE_MS);
}
