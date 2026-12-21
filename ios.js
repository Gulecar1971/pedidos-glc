/* Ajustes para usar la app desde el iPhone (o cualquier celular sin la app de Android), abriéndola desde Safari. */
'use strict';

/* Mandar el pedido como imagen: en iPhone se abre el menú de compartir (WhatsApp, etc.) */
compartirPedido = async function (p) {
  const c = S.clientes[p.cliente_id] || {};
  const url = imagenPedido(p);
  try {
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], 'pedido-' + p.numero + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text: textoCorto(p) });
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; console.error(e); }
  // si el celular no deja compartir la imagen, se manda el texto por WhatsApp
  wa(c.telefono, textoCorto(p));
};
