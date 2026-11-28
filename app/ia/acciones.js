// Executes the actions of app/ia/herramientas.js against the engine and the interface.
// Each action returns { ok, texto } where texto is a short line with the result, in Spanish.
import { AMARILLO, COLORES } from '../motor/semaforo.js';
import { PLAN } from '../motor/plan.js';
import {
  DIAS, numero, fechaHora, diaPorNombre, buscarLote, buscarCamion, consultarSalida, rutaAlternativa,
  tramoCortadoRelevante, tramoDudoso, prioridades,
} from '../motor/consultas.js';

const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

// Two crossings of "el desagüe" are different places: the nearest town tells them apart.
export function nombreTramo(mundo, k) {
  const t = mundo.tramos[k];
  const c = mundo.cercaDe(k);
  const donde = c ? (c.km < 1 ? ` en ${c.nombre}` : `, a ${Math.round(c.km)} km de ${c.nombre}`) : '';
  if (t.cruza) {
    const tipo = { river: 'del río', stream: 'del arroyo', canal: 'del canal', drain: 'del desagüe', ditch: 'de la zanja' }[t.agua_tipo] ?? 'del curso de agua';
    return `el cruce ${tipo}${t.agua_nombre ? ` ${t.agua_nombre}` : ''}${donde}`;
  }
  return t.nombre ? `el tramo de ${t.nombre}${donde}` : `el camino${donde || ' seleccionado'}`;
}

// Plan of the day for one truck driver, written to that driver.
export function mensajePlanPara(control, camionId) {
  const { mundo, estado: est } = control;
  const chofer = mundo.flota.find((f) => f.id === camionId).chofer;
  const v = est.camiones.find((x) => x.id === camionId)?.viaje;
  if (!v) {
    const sinSalida = est.lotes.filter((e) => e.sinSalidaDesde !== null && e.campo + e.bolsa > 0).length;
    return sinSalida
      ? `${chofer}, por ahora quedate en el acopio: hay ${sinSalida} lotes sin salida. Te aviso apenas reabra un camino.`
      : `${chofer}, por ahora no tenés viaje asignado. Te aviso.`;
  }
  const lote = mundo.lotes[v.i];
  const partes = [`${chofer}, vas al lote de ${lote.productor}: ${numero(v.km, 1)} km ${v.alternativa ? 'por la ruta alternativa, la habitual está cortada' : 'por la ruta habitual'}.`];
  if (v.amarillos.length) partes.push(`Pasás por ${v.amarillos.length} ${v.amarillos.length === 1 ? 'tramo dudoso' : 'tramos dudosos'}: si ves agua, avisame.`);
  partes.push(`Cargás ${v.carga} t y estás de vuelta a las ${String(v.vuelve % 24).padStart(2, '0')}:00.`);
  return partes.join(' ');
}

export function crearAcciones(control, ui) {
  const { mundo } = control;
  const loteDe = (id) => (id ? buscarLote(mundo, id) : null);
  const camionDe = (id) => (id ? buscarCamion(mundo, id) : null);
  const tramoDe = (id) => (id !== undefined && id !== null && mundo.porId.has(String(id)) ? mundo.porId.get(String(id)) : null);

  const acciones = {
    enfocar({ tipo, id }) {
      if (tipo === 'zona') {
        ui.mapa.enfocarZona();
        return { ok: true, texto: null };
      }
      if (tipo === 'lote') {
        const lote = loteDe(id);
        if (!lote) return { ok: false, texto: `No encuentro el lote "${id}".` };
        control.seleccionar({ tipo: 'lote', id: lote.id });
        ui.mapa.enfocarLote(lote.id);
        return { ok: true, texto: null };
      }
      if (tipo === 'camion') {
        const camion = camionDe(id);
        const c = camion && control.estado.camiones.find((x) => x.id === camion.id);
        if (!c) return { ok: false, texto: `No encuentro el camión "${id}".` };
        if (!c.viaje) return { ok: true, texto: `El camión ${camion.numero} está en el acopio.` };
        control.seleccionar({ tipo: 'lote', id: c.viaje.lote });
        ui.mapa.enfocarViaje(c.viaje);
        return { ok: true, texto: null };
      }
      const k = tramoDe(id);
      if (k === null) return { ok: false, texto: `No encuentro el tramo "${id}".` };
      control.seleccionar({ tipo: 'tramo', k });
      ui.mapa.enfocarTramo(k);
      return { ok: true, texto: null };
    },

    explicar_tramo({ tramo, lote } = {}) {
      let k = tramoDe(tramo);
      if (k === null && control.seleccion?.tipo === 'tramo') k = control.seleccion.k;
      if (k === null) {
        const sel = lote ? loteDe(lote) : control.seleccion?.tipo === 'lote' ? loteDe(control.seleccion.id) : null;
        const r = tramoCortadoRelevante(mundo, control.estado, control.h, sel?.id) ?? tramoCortadoRelevante(mundo, control.estado, control.h);
        if (r) k = r.k;
      }
      if (k === null) return { ok: false, texto: 'Ahora no hay ningún tramo cortado en las rutas de los lotes. Tocá un tramo en el mapa y te explico su color.' };
      control.seleccionar({ tipo: 'tramo', k });
      ui.mapa.enfocarTramo(k);
      const e = mundo.explicar(k, control.h);
      return { ok: true, texto: null, datos: e, k };
    },

    mover_lote({ lote, dia }) {
      const l = loteDe(lote);
      const d = typeof dia === 'number' ? dia : diaPorNombre(String(dia ?? ''), control.h);
      if (!l) return { ok: false, texto: `No encuentro el lote "${lote}".` };
      if (d === null || d === undefined) return { ok: false, texto: `No entiendo el día "${dia}".` };
      if (d * 24 + PLAN.horaHasta <= control.h) return { ok: false, texto: `El ${DIAS[d]} ya pasó.` };
      const i = mundo.lotes.indexOf(l);
      const enCampo = control.estado.lotes[i].campo + control.estado.lotes[i].bolsa;
      if (enCampo <= 0) return { ok: false, texto: `En el lote de ${l.productor} no queda nada por sacar.` };
      const consulta = consultarSalida(mundo, control.estado, control.h, l.id, enCampo, d);
      control.decidir({ tipo: 'mover', lote: l.id, dia: d });
      control.seleccionar({ tipo: 'lote', id: l.id });
      ui.mapa.enfocarLote(l.id);
      const aviso = consulta.posible === false && !consulta.toneladas_posibles ? ` Ojo: ${consulta.motivo}` : consulta.toneladas_posibles < enCampo ? ` Ese día entran ${numero(consulta.toneladas_posibles)} t de las ${numero(enCampo)}.` : '';
      return { ok: true, texto: `Lote de ${l.productor} movido al ${DIAS[d]}: ese día sale primero.${aviso}` };
    },

    reasignar_camion({ camion, lote }) {
      const c = camionDe(camion);
      const l = loteDe(lote);
      if (!c) return { ok: false, texto: `No encuentro el camión "${camion}".` };
      if (!l) return { ok: false, texto: `No encuentro el lote "${lote}".` };
      const eLote = control.estado.lotes[mundo.lotes.indexOf(l)];
      if (eLote.campo + eLote.bolsa <= 0) return { ok: false, texto: `En el lote de ${l.productor} ya no queda grano por cargar${eLote.viaje > 0 ? `: las últimas ${numero(eLote.viaje)} t están en camino` : ''}. No reasigno el camión ${c.numero}.` };
      control.decidir({ tipo: 'camion', camion: c.id, lote: l.id });
      control.seleccionar({ tipo: 'lote', id: l.id });
      ui.mapa.enfocarLote(l.id);
      const sale = mundo.tieneSalida(mundo.real, l, control.h);
      return { ok: true, texto: `Camión ${c.numero} (${c.chofer}) asignado al lote de ${l.productor} desde su próximo viaje.${sale ? '' : ' Ahora ese lote no tiene salida: sale cuando reabra.'}` };
    },

    otra_ruta({ camion, lote } = {}) {
      let l = loteDe(lote);
      const c = camionDe(camion);
      const enViaje = c && control.estado.camiones.find((x) => x.id === c.id)?.viaje;
      if (!l && enViaje) l = mundo.lotes[enViaje.i];
      if (!l && c) {
        // The truck is at the depot: its next lot is the first of the plan that has a way out.
        const p = prioridades(mundo, control.estado, control.h).find((x) => x.tiene_salida);
        if (p) l = mundo.lotes.find((x) => x.id === p.lote);
      }
      if (!l) return { ok: false, texto: c ? `El camión ${c.numero} no tiene ningún lote con salida ahora.` : 'Decime qué camión o qué lote.' };
      const actual = control.decisionesEn(control.h).evitar[l.id];
      const alt = rutaAlternativa(mundo, control.h, l, actual);
      const quien = c ? `Camión ${c.numero} (${c.chofer})` : 'Los camiones';
      if (!alt.posible) return { ok: false, texto: `${quien}, lote de ${l.productor}: ${alt.motivo}` };
      control.decidir({ tipo: 'evitar', lote: l.id, tramos: [alt.evita_k] });
      control.seleccionar({ tipo: 'lote', id: l.id });
      ui.mapa.enfocarRuta(alt.ruta, l.id);
      return {
        ok: true,
        texto: `${quien} al lote de ${l.productor}: nueva ruta de ${numero(alt.km_despues, 1)} km (antes ${numero(alt.km_antes, 1)}). Evita ${nombreTramo(mundo, alt.evita_k)}, que está en ${alt.color_evitado}${alt.tramos_amarillos ? `. La nueva pasa por ${alt.tramos_amarillos} ${alt.tramos_amarillos === 1 ? 'tramo dudoso' : 'tramos dudosos'}` : ''}. Vale desde el próximo viaje.`,
      };
    },

    avisar({ a, id, mensaje } = {}) {
      if (a === 'camioneros' || (a === 'camionero' && !id)) {
        ui.chats.enviar('camionero', { a: 'todos', texto: mensaje || ((c) => mensajePlanPara(control, c.id)) });
        return { ok: true, texto: mensaje ? 'Mensaje enviado a los 12 camioneros.' : 'Le mandé a cada uno de los 12 camioneros su lote y su ruta.' };
      }
      if (a === 'camionero') {
        const c = camionDe(id);
        if (!c) return { ok: false, texto: `No encuentro el camión "${id}".` };
        // Without a dictated text, a check-in in the first person: the driver already has the plan of the day.
        const v = control.estado.camiones.find((x) => x.id === c.id)?.viaje;
        const consulta = v
          ? `${c.chofer}, ¿cómo venís? Te tengo yendo al lote de ${mundo.lotes[v.i].productor} (${numero(v.km, 1)} km) y de vuelta a las ${String(v.vuelve % 24).padStart(2, '0')}:00. Cualquier cosa que veas en el camino, avisame.`
          : mensajePlanPara(control, c.id);
        ui.chats.enviar('camionero', { a: c.id, texto: mensaje || consulta, abrir: true });
        return { ok: true, texto: `Mensaje enviado a ${c.chofer}, camión ${c.numero}.` };
      }
      if (a === 'productor' && id) {
        const l = loteDe(id);
        if (!l) return { ok: false, texto: `No encuentro el lote "${id}".` };
        ui.chats.enviar('productor', { a: l.id, texto: mensaje || mensajeProductor(control, l), abrir: true });
        return { ok: true, texto: `Mensaje enviado a ${l.productor}.` };
      }
      if (a === 'embolsar') {
        // Only the producers who can bag: silo bag available and grain still unprotected.
        const conBolsa = mundo.lotes.filter((l, i) => l.silobolsa && control.estado.lotes[i].campo > 0);
        for (const l of conBolsa) ui.chats.enviar('productor', { a: l.id, texto: `Conviene cosechar y embolsar las ${numero(control.estado.lotes[mundo.lotes.indexOf(l)].campo)} t que quedan en tu lote antes de que se corte el camino.` });
        return { ok: true, texto: conBolsa.length ? `Aviso de embolsar enviado a ${conBolsa.length} productores con silobolsa y grano en el campo: ${lista(conBolsa.map((l) => l.productor))}.` : 'Ningún productor con silobolsa tiene grano sin proteger en el campo.' };
      }
      const pendientes = mundo.lotes.filter((l, i) => control.estado.lotes[i].campo + control.estado.lotes[i].bolsa > 0);
      if (mensaje) ui.chats.enviar('productor', { a: 'todos', texto: mensaje });
      else for (const l of pendientes) ui.chats.enviar('productor', { a: l.id, texto: mensajeProductor(control, l) });
      return { ok: true, texto: mensaje ? 'Mensaje enviado a los productores.' : `Mensaje enviado a ${pendientes.length} productores con grano en el campo.` };
    },

    preguntar_camionero({ tramo } = {}) {
      let k = tramoDe(tramo);
      let dudoso = null;
      if (k === null && control.seleccion?.tipo === 'tramo' && mundo.color(mundo.real, control.seleccion.k, control.h) === AMARILLO) k = control.seleccion.k;
      if (k === null) {
        dudoso = tramoDudoso(mundo, control.estado, control.h);
        if (dudoso) k = dudoso.k;
      }
      if (k === null) return { ok: false, texto: 'Ahora no hay ningún tramo amarillo en la ruta de un camión.' };
      if (mundo.color(mundo.real, k, control.h) !== AMARILLO) return { ok: false, texto: `Ese tramo está en ${COLORES[mundo.color(mundo.real, k, control.h)]}: solo pregunto por tramos amarillos.` };
      ui.preguntarCamionero(k, dudoso);
      return { ok: true, texto: null };
    },
  };

  return {
    ejecutar(nombre, args) {
      const fn = acciones[nombre];
      if (!fn) return { ok: false, texto: `Acción desconocida: ${nombre}` };
      try {
        return fn(args ?? {});
      } catch (e) {
        console.error(e);
        return { ok: false, texto: 'No pude hacer eso.' };
      }
    },
  };
}

// Message for one producer, from the state of its lot.
export function mensajeProductor(control, lote) {
  const { mundo, estado: est, h } = control;
  const i = mundo.lotes.indexOf(lote);
  const e = est.lotes[i];
  const camiones = est.camiones.filter((c) => c.viaje && c.viaje.i === i).length;
  const sale = mundo.tieneSalida(mundo.real, lote, h);
  if (!sale) {
    const reabre = mundo.reapertura(mundo.creencia(h), lote, h);
    const cuando = reabre === Infinity ? 'después del jueves 4' : `el ${fechaHora(reabre)}`;
    if (e.bolsa > 0) return `Tu lote está sin salida. Hay ${numero(e.bolsa)} t embolsadas: quedan protegidas. Calculo que el camino reabre ${cuando}.`;
    if (lote.silobolsa && e.campo > 0) return `Tu lote quedó sin salida con ${numero(e.campo)} t sin embolsar. Calculo que el camino reabre ${cuando}. Si podés entrar a cosechar antes, conviene embolsar.`;
    return `Tu lote está sin salida y quedan ${numero(e.campo)} t. Calculo que el camino reabre ${cuando}: te aviso apenas se pueda entrar.`;
  }
  if (camiones && e.campo === 0 && e.bolsa > 0) return `Reabrió tu camino. Hoy van ${camiones} ${camiones === 1 ? 'camión' : 'camiones'} a retirar el grano embolsado. Quedan ${numero(e.bolsa)} t en la bolsa.`;
  if (camiones) return `Hoy van ${camiones} ${camiones === 1 ? 'camión' : 'camiones'} a tu lote. Quedan ${numero(e.campo + e.bolsa)} t por sacar.`;
  const corte = mundo.corte(mundo.creencia(h), lote, h);
  return `Tu lote tiene salida. Quedan ${numero(e.campo + e.bolsa)} t${corte === Infinity ? '' : `; calculo que el camino se corta el ${fechaHora(corte)}`}.`;
}
