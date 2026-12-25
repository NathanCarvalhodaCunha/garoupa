/** Um comando do PostgreSQL aceita até 65.535 valores: listas longas vão em partes. */
export const inBatches = <T>(rows: T[], size = 1000): T[][] =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
