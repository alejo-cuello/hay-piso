// Actions the AI can take. The same list is sent to the language model (as tools) and used by the
// fallback matcher. Every action is executed by the engine in the browser: the model only chooses it.

export const HERRAMIENTAS = [
  {
    nombre: 'enfocar',
    descripcion: 'Mueve la cámara del mapa y resalta algo: la ruta de un lote, un tramo, un camión o toda la zona.',
    parametros: {
      type: 'object',
      properties: {
        tipo: { type: 'string', enum: ['lote', 'tramo', 'camion', 'zona'] },
        id: { type: 'string', description: 'Identificador del lote (L01), del tramo o del camión (C3). No hace falta para zona.' },
      },
      required: ['tipo'],
    },
  },
  {
    nombre: 'explicar_tramo',
    descripcion: 'Muestra en el mapa por qué un tramo está de ese color (lluvia acumulada, superficie, cruce de agua y humedad). Sin tramo, usa el seleccionado o el corte más relevante.',
    parametros: {
      type: 'object',
      properties: { tramo: { type: 'string', description: 'Identificador del tramo. Opcional.' }, lote: { type: 'string', description: 'Lote cuya ruta habitual interesa. Opcional.' } },
    },
  },
  {
    nombre: 'mover_lote',
    descripcion: 'Cambia el día en que se despacha un lote: lo adelanta o lo posterga. Ese día el lote sale primero.',
    parametros: {
      type: 'object',
      properties: { lote: { type: 'string' }, dia: { type: 'string', description: 'Nombre del día: jueves, viernes, sábado, domingo, lunes, martes, miércoles, hoy o mañana.' } },
      required: ['lote', 'dia'],
    },
  },
  {
    nombre: 'reasignar_camion',
    descripcion: 'Asigna un camión a un lote desde su próximo viaje.',
    parametros: { type: 'object', properties: { camion: { type: 'string', description: 'C1 a C12.' }, lote: { type: 'string' } }, required: ['camion', 'lote'] },
  },
  {
    nombre: 'otra_ruta',
    descripcion: 'Elige otra ruta para un camión (o para un lote): evita el tramo más dudoso de la ruta actual.',
    parametros: { type: 'object', properties: { camion: { type: 'string', description: 'C1 a C12.' }, lote: { type: 'string' } } },
  },
  {
    nombre: 'avisar',
    descripcion: 'Manda un mensaje de WhatsApp (simulado) a los camioneros, a los productores, a un camionero o a un productor.',
    parametros: {
      type: 'object',
      properties: {
        a: { type: 'string', enum: ['camioneros', 'productores', 'camionero', 'productor', 'embolsar'], description: 'embolsar: avisa a los productores con silobolsa y grano en el campo que conviene embolsar.' },
        id: { type: 'string', description: 'Camión (C3) o lote (L01) cuando el mensaje es para uno solo.' },
        mensaje: { type: 'string', description: 'Texto del mensaje, corto y concreto. Si falta, se arma con el plan del día.' },
      },
      required: ['a'],
    },
  },
  {
    nombre: 'preguntar_camionero',
    descripcion: 'Le pregunta a un camionero si se puede pasar por un tramo amarillo. Su respuesta cambia el color del tramo y recalcula el plan.',
    parametros: { type: 'object', properties: { tramo: { type: 'string', description: 'Identificador del tramo. Opcional: sin él, el más dudoso en ruta.' } } },
  },
];
