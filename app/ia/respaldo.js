// Answers without a language model: a small keyword matcher over the same actions and engine queries.
// It is what the app uses when no model is configured or the model does not answer in 8 seconds.
import { numero, buscarLote, buscarCamion, diaPorNombre, prioridades, consultarSalida, resumenClima, DIAS } from '../motor/consultas.js';

const limpiar = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

export const SUGERIDAS = [
  '¿Qué saco primero?',
  '¿Puedo sacar 300 toneladas del lote de Pérez el jueves?',
  '¿Por qué no puedo pasar por ese camino?',
  'Avisá a los camioneros',
  'Mandá el camión 3 por otro lado',
];

// Returns { texto, acciones: [{ nombre, args }] }. The caller executes the actions and appends their result.
export function responderSinModelo(control, pregunta) {
  const { mundo, estado: est, h } = control;
  const q = limpiar(pregunta);

  if (control.hoy) return { texto: 'Estás viendo el mapa de hoy. Volvé a la semana simulada para operar el plan.', acciones: [] };

  if (/camion(ero)?\s*\d+|cami[oó]n\s+\d+/.test(q) && /(otro lado|otra ruta|otro camino|desvi|por otro)/.test(q)) {
    const c = buscarCamion(mundo, q);
    return { texto: `Busco otra ruta para el camión ${c?.numero ?? ''}.`, acciones: [{ nombre: 'otra_ruta', args: { camion: c?.id } }] };
  }

  if (/(otro lado|otra ruta|otro camino|desvi)/.test(q)) {
    const l = buscarLote(mundo, q);
    return { texto: 'Busco otra ruta.', acciones: [{ nombre: 'otra_ruta', args: { lote: l?.id ?? (control.seleccion?.tipo === 'lote' ? control.seleccion.id : undefined) } }] };
  }

  // A message for one person, named: a truck driver or a producer.
  if (/(avis|mensaje|escrib|dec[ií]le|mand)/.test(q) && !/(otro lado|otra ruta|otro camino|desvi)/.test(q)) {
    const chofer = /\d/.test(q) ? null : buscarCamion(mundo, q);
    if (chofer) return { texto: `Le escribo a ${chofer.chofer}.`, acciones: [{ nombre: 'avisar', args: { a: 'camionero', id: chofer.id } }] };
    const productor = /(mensaje|escrib|avis)/.test(q) ? buscarLote(mundo, q) : null;
    if (productor && !/(camion|cami[oó]n)/.test(q)) return { texto: `Le escribo a ${productor.productor}.`, acciones: [{ nombre: 'avisar', args: { a: 'productor', id: productor.id } }] };
  }

  if (/(avis|mensaje|mand).*(camioner|chofer)/.test(q)) {
    return { texto: 'Les mando el plan del día a los camioneros.', acciones: [{ nombre: 'avisar', args: { a: 'camioneros' } }] };
  }

  if (/embols/.test(q) && /(avis|mensaje|mand|dec[ií])/.test(q)) {
    return { texto: 'Les aviso a los productores que pueden embolsar.', acciones: [{ nombre: 'avisar', args: { a: 'embolsar' } }] };
  }

  if (/(avis|mensaje|mand).*(productor)/.test(q)) {
    return { texto: 'Le aviso a cada productor cómo está su lote.', acciones: [{ nombre: 'avisar', args: { a: 'productores' } }] };
  }

  if (/(pregunt).*(camioner|chofer)/.test(q) || /se puede pasar/.test(q)) {
    return { texto: 'Le pregunto al camionero por el tramo más dudoso.', acciones: [{ nombre: 'preguntar_camionero', args: {} }] };
  }

  const lote = buscarLote(mundo, q);
  const toneladas = q.match(/(\d[\d.]*)\s*(t\b|tn|ton)/);
  const diaTexto = q.match(/\b(hoy|manana|jueves|viernes|sabado|domingo|lunes|martes|miercoles)\b/);

  if (lote && /(puedo|se puede|podemos|sacar|saco)/.test(q) && (toneladas || diaTexto)) {
    const dia = diaPorNombre(diaTexto ? diaTexto[1] : 'hoy', h);
    const t = toneladas ? Number(toneladas[1].replace(/\./g, '')) : est.lotes[mundo.lotes.indexOf(lote)].campo;
    const c = consultarSalida(mundo, est, h, lote.id, t, dia);
    let texto;
    if (c.posible) {
      texto = `Sí. El ${c.dia} el lote de ${c.productor} tiene salida ${c.basado_en === 'pronóstico' ? 'según el pronóstico' : ''} ${c.ventana}: son ${c.viajes_necesarios} viajes de ${c.horas_por_viaje} horas por una ruta de ${numero(c.ruta_km, 1)} km, con ${c.camiones_necesarios} camiones.`;
      if (c.por_alternativa) texto += ' Va por ruta alternativa: la habitual tiene un tramo cortado.';
      if (c.tramos_amarillos) texto += ` Pasa por ${c.tramos_amarillos} ${c.tramos_amarillos === 1 ? 'tramo dudoso' : 'tramos dudosos'}: conviene confirmarlo con el camionero.`;
      texto += ' Si querés lo muevo a ese día.';
    } else {
      texto = `No. ${c.motivo}${c.reapertura_prevista ? ` Calculo que reabre el ${c.reapertura_prevista}.` : ''}`;
    }
    return { texto: texto.replace(/\s+/g, ' '), acciones: [{ nombre: 'enfocar', args: { tipo: 'lote', id: lote.id } }] };
  }

  if (lote && /(mov|adelant|posterg|pas[aá])/.test(q) && diaTexto) {
    return { texto: `Muevo el lote de ${lote.productor}.`, acciones: [{ nombre: 'mover_lote', args: { lote: lote.id, dia: diaTexto[1] } }] };
  }

  const camion = /cami[oó]n|camion/.test(q) ? buscarCamion(mundo, q) : null;
  if (camion && lote && /(asign|mand|pas[aá]|pon)/.test(q)) {
    return { texto: `Reasigno el camión ${camion.numero}.`, acciones: [{ nombre: 'reasignar_camion', args: { camion: camion.id, lote: lote.id } }] };
  }

  if (/(que saco primero|saco primero|prioridad|primero|urgen|que conviene sacar)/.test(q)) {
    const p = prioridades(mundo, est, h);
    if (!p.length) return { texto: 'No queda grano en el campo: ya salió todo.', acciones: [] };
    const conSalida = p.filter((x) => x.tiene_salida);
    const top = (conSalida.length ? conSalida : p).slice(0, 3);
    const texto = conSalida.length
      ? `Primero ${lista(top.map((x) => `el lote de ${x.productor}`))}.\n\n${top.map((x) => `${x.puesto}. ${x.productor}: ${x.motivo}.`).join('\n')}\n\nLa regla es fija: toneladas en el campo (doble si no hay silobolsa) dividido por las horas de jornada que quedan hasta el corte. Gana el número más alto.`
      : `Ahora ningún lote tiene salida. Cuando reabran, el orden es: ${lista(top.map((x) => x.productor))}.`;
    return { texto, acciones: [{ nombre: 'enfocar', args: { tipo: 'lote', id: top[0].lote } }] };
  }

  if (/(por que|porque|por qu)/.test(q) && /(pasar|camino|tramo|cortad|rojo|amarillo|color)/.test(q)) {
    return { texto: null, acciones: [{ nombre: 'explicar_tramo', args: { lote: lote?.id } }], explicar: true };
  }

  if (lote) {
    return { texto: null, acciones: [{ nombre: 'enfocar', args: { tipo: 'lote', id: lote.id } }], lote: lote.id };
  }

  if (/(llueve|lluvia|llover|pronostico|va a llover)/.test(q)) {
    const c = resumenClima(mundo, h);
    const previsto = Object.entries(c.lluvia_prevista_mm).map(([d, mm]) => `${d}: ${numero(mm, 1)} mm`).join('; ');
    const campo = /(tonelada|queda|campo)/.test(q) ? ` En el campo quedan ${numero(control.contadores.campo)} t sin protección y ${numero(control.contadores.bolsa)} embolsadas.` : '';
    return {
      texto: `En Arteaga llovieron ${numero(c.lluvia_24h_mm, 1)} mm en las últimas 24 horas. Lo que espero (${c.vista}): ${previsto}.${campo}`,
      acciones: [],
    };
  }

  if (/(hay piso|como esta|estado|resumen|caminos|cuant.*(tonelada|queda)|que queda|toneladas)/.test(q)) {
    const r = mundo.resumenColores(h);
    const c = control.contadores;
    return {
      texto: `${DIAS[Math.floor(h / 24)]}, ${String(h % 24).padStart(2, '0')}:00. Caminos de tierra: ${numero(r.verde)}% en verde, ${numero(r.amarillo)}% en amarillo y ${numero(r.rojo)}% en rojo. En el campo quedan ${numero(c.campo)} t sin protección y ${numero(c.bolsa)} embolsadas; ${c.sin_salida} lotes sin salida.`,
      acciones: [{ nombre: 'enfocar', args: { tipo: 'zona' } }],
    };
  }

  return {
    texto: 'Ahora estoy sin el modelo de lenguaje y entiendo pedidos puntuales: qué sacar primero, si se puede sacar un lote un día, por qué un tramo está cortado, avisar a camioneros o productores, mover un lote, reasignar un camión o mandarlo por otra ruta.',
    acciones: [],
    sinCoincidencia: true, // nothing recognised: this text must never be used to fill in for the model
  };
}
