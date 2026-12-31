import { create } from 'zustand';

let nextId = 1;

export const useToasts = create((set) => ({
  items: [],
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));

function push(tone, message) {
  const id = nextId;
  nextId += 1;
  useToasts.setState((s) => ({ items: [...s.items, { id, tone, message }] }));
  setTimeout(() => useToasts.getState().dismiss(id), 6000);
}

export const toast = {
  success: (message) => push('success', message),
  error: (message) => push('error', message),
};
