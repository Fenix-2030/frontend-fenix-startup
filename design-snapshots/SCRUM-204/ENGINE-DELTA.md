# SCRUM-204 — cambios del motor (`fenix-engine.js`) para la escena 2 con mapa real

Fuente: Claude Design, proyecto "Hero interactivo para Fénix" (artifact EcfScHsNKhZ6LzCQ1yqSdy, versión 1794883006-84b2).
El resto del motor no cambia respecto del snapshot de SCRUM-65. Si la página no tiene `geo`/`shape`, sigue funcionando con las fichas `tile`.

## 1. Montaje
```js
const geo=q('geo'),shapes=qa('shape');shapes.forEach(el=>{el._path=el.querySelector('path')});
```

## 2. `layout()` — después de posicionar `tiles` y `pins` (antes de calcular la línea `link`)
```js
let zt=t;
if(geo&&shapes.length){
  const GW=+geo.dataset.w,GH=+geo.dataset.h,gh=Math.min(a.h,a.w*GH/GW),k=gh/GH,gw=GW*k,
        ox=Math.max(0,(a.w-gw)/2-gw*.05),oy=(a.h-gh)/2,fpx=clamp(gh*.021,9,13);
  Object.assign(geo.style,{left:ox+'px',top:oy+'px',width:gw+'px',height:gh+'px',fontSize:fpx/k+'px',strokeWidth:1.5/k});
  const hs=shapes.find(el=>el.dataset.home)||shapes[0],hx=+hs.dataset.x,hy=+hs.dataset.y,hsz=+hs.dataset.s;
  home={x:ox+hx*k,y:oy+(hy-Math.min(30,hsz*.3))*k};
  zt=hsz*k;
  shapes.forEach(el=>{
    el._d=Math.hypot(+el.dataset.x-hx,+el.dataset.y-hy)/150;
    const tx=el.querySelector('text');
    if(tx)tx.style.display=+el.dataset.s*k>=fpx*(2.3+.34*+el.dataset.n)?'':'none';
  });
  pins.forEach(el=>{if(el.dataset.gx)el._p={x:ox+ +el.dataset.gx*k,y:oy+ +el.dataset.gy*k}});
}
```
Y en el objeto de layout: `t:zt` (antes `t`), que es el tamaño final del zoom de la cancha (`fs=lerp(1,L.t*.6/L.fw,z)`).

## 3. `frame()` — dentro del bloque del mapa, junto a la animación de `tiles`
```js
shapes.forEach(el=>{
  const t=ease.out(seg(p,.27+el._d*.013,.34+el._d*.013));
  el.style.opacity=clamp(t*1.5);
  el.style.transform='scale('+lerp(.84,1,t)+')';
  if(el._path)el._path.style.strokeDashoffset=1-t;
});
```

## 4. Markup
- Las 23 fichas `data-fx="tile"` se reemplazan por `<svg data-fx="geo" data-w="860" data-h="1000" viewBox="0 0 860 1000">` con 34 `<g data-fx="shape" data-x data-y data-s data-n [data-home="1"]>` (path con `pathLength="1"` + `<text>` con el nombre). Máscara radial en los bordes.
- Pines con `data-gx`/`data-gy` (coordenadas del viewBox del mapa). La etiqueta de "Los Tigres de La Florida" pasa de `left:14px` a `right:14px`.
