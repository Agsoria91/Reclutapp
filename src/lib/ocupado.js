// Pedidos a la base en curso: lo usan los botones "ocupados" (no se pueden apretar dos veces mientras se guarda).
let enCurso = 0;
const esperando = new Set();
export const pedidosEnCurso = () => enCurso;

export function fetchContado(...args) {
  enCurso++;
  const fin = () => { enCurso--; if (!enCurso) { for (const f of [...esperando]) f(); esperando.clear(); } };
  return fetch(...args).finally(fin);
}
// Se resuelve cuando no queda ningún pedido en curso.
export function cuandoTermine() {
  return enCurso ? new Promise((r) => esperando.add(r)) : Promise.resolve();
}
