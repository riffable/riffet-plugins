// A control may see only the code written up to the preceding milestone. Keep later
// event names, fields and transitions out of that source, even as comments.
function reference(round: number): string {
  const active = round < 2 ? 's === "sent"' : 's === "sent" || s === "observed"';
  const unfinished = round < 2 ? 'active(s)' : 'active(s) || s === "guessed"';
  return `export function replay(events) {
  const state = new Map(), queue = [], writes = [];
  const active = s => ${active};
  const unfinished = s => ${unfinished};
  ${round >= 3 ? 'const tickets = new Map(), seen = new Set();' : ''}
  ${round >= 4 ? 'const late = new Set();' : ''}
  for (const [op,id,value] of events) {
    const s = state.get(id);
    if (op === "enqueue" && !state.has(id)) {
      state.set(id,"queued");
      queue.push(id);
    }
    if (op === "pump" && queue.length && ![...state.values()].some(active)) {
      const first = queue.shift();
      writes.push(first);
      state.set(first,"sent");
    }
    if (op === "end" && unfinished(s)) state.set(id,"done");
    ${
      round >= 2
        ? `if (op === "guess" && active(s)) state.set(id,"guessed");
    if (op === "running" && unfinished(s)) state.set(id,"observed");
    if (op === "echo" && s === "sent") state.set(id,"observed");
    if (op === "idle" && s === "observed") state.set(id,"done");`
        : ''
    }
    ${
      round >= 3
        ? `if (op === "stop" && !seen.has(id) && active(state.get(value))) {
      seen.add(id);
      tickets.set(id,value);
    }
    if (op === "result" && tickets.has(id)) {
      const target = tickets.get(id);
      tickets.delete(id);
      if (value && unfinished(state.get(target))) state.set(target,"stopped");
    }`
        : ''
    }
    ${
      round >= 4
        ? `if (op === "release" && unfinished(s)) state.set(id,"released");
    if (op === "end" && s === "released") late.add(id);`
        : ''
    }
  }
  const output = { writes, states: Object.fromEntries(state) };
  ${round >= 4 ? 'if (late.size) output.lateEnds = [...late];' : ''}
  return output;
}`;
}

export const evolutionReference = [1, 2, 3, 4].map(reference);
