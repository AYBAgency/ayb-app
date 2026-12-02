const P = (d: string) => () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square"><path d={d} /></svg>
);
export const Icon = {
  start: P('M3 11l9-7 9 7v9h-6v-6H9v6H3z'),
  klanten: P('M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 100-6M22 21c0-3-2-5-5-5'),
  offertes: P('M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8'),
  maquette: P('M12 2l9 5v10l-9 5-9-5V7zM12 12l9-5M12 12v10M12 12L3 7'),
  leveranciers: P('M2 7h12v10H2zM14 10h4l4 4v3h-8M6 20a2 2 0 100-4 2 2 0 000 4zM18 20a2 2 0 100-4 2 2 0 000 4z'),
  instellingen: P('M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 1-2-2V4h-4v2L9 8 7 7 5 11l2 1v0l-2 1 2 4 2-1 2 2v2h4v-2l2-2 2 1 2-4z'),
  dashboard: P('M3 3v18h18M7 17v-5M12 17V8M17 17v-8'),
  euro: P('M18 6a7 7 0 100 12M4 10h10M4 14h10'),
  premie: P('M12 3l2.6 5.6 6 .7-4.4 4.1 1.2 6L12 16.5 6.6 19.4l1.2-6L3.4 9.3l6-.7z'),
  planning: P('M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M7 14h4M7 17h7'),
  nazorg: P('M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z'),
  meerwerk: P('M6 2h9l5 5v15H6zM14 2v6h6M13 11v8M9 15h8'),
  uren: P('M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2'),
  boekhouding: P('M4 3h16v18H4zM8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 19h0'),
  portaal: P('M3 4h18v12H3zM8 20h8M12 16v4'),
  nieuw: P('M12 5v14M5 12h14'),
  account: P('M12 12a5 5 0 100-10 5 5 0 000 10zM3 22c0-5 4-8 9-8s9 3 9 8'),
};
